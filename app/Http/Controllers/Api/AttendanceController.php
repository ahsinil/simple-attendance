<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Attendance;
use App\Models\AttendanceRequest;
use App\Models\Location;
use App\Services\AttendanceService;
use App\Services\DeviceService;
use App\Services\IpValidationService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

class AttendanceController extends Controller
{
    protected AttendanceService $attendanceService;
    protected DeviceService $deviceService;
    protected IpValidationService $ipValidationService;

    public function __construct(
        AttendanceService $attendanceService,
        DeviceService $deviceService,
        IpValidationService $ipValidationService
    ) {
        $this->attendanceService = $attendanceService;
        $this->deviceService = $deviceService;
        $this->ipValidationService = $ipValidationService;
    }

    /**
     * Submit attendance scan.
     */
    public function scan(Request $request): JsonResponse
    {
        $attendanceMethod = \App\Models\AppSetting::get('attendance_method', 'barcode');
        
        $rules = [
            'gps_lat' => 'required|numeric|between:-90,90',
            'gps_lng' => 'required|numeric|between:-180,180',
            'gps_accuracy' => 'nullable|numeric|min:0',
            'device_fingerprint' => 'nullable|string',
            'screen_resolution' => 'nullable|string|max:20',
            'timezone' => 'nullable|string|max:50',
            'canvas_fingerprint' => 'nullable|string',
        ];

        if ($attendanceMethod === 'click') {
            $rules['location_id'] = 'required|exists:locations,id';
        } else {
            $rules['barcode'] = 'required|string';
        }

        $request->validate($rules);

        $user = $request->user();

        // Validate IP whitelist
        if (!$this->ipValidationService->isAllowed($request->ip())) {
            return response()->json([
                'success' => false,
                'error' => 'Attendance not allowed from this IP address',
                'ip_address' => $request->ip(),
            ], 403);
        }

        // Enforce device lock when enabled (never bypass if fingerprint is missing)
        $deviceFingerprint = $request->input('device_fingerprint') ?: $request->header('X-Device-Fingerprint');
        if ($this->deviceService->isDeviceRegistrationEnabled()) {
            if (!$deviceFingerprint) {
                return response()->json([
                    'success' => false,
                    'error' => 'Device identification is required. Please refresh and try again.',
                ], 400);
            }

            $deviceInfo = $this->deviceService->getDeviceInfo($request);
            $deviceResult = $this->deviceService->registerOrValidateDevice(
                $user,
                $deviceFingerprint,
                $deviceInfo
            );

            if (!$deviceResult['valid']) {
                return response()->json([
                    'success' => false,
                    'error' => $deviceResult['error'],
                ], 400);
            }
        }

        // Process the scan
        if ($attendanceMethod === 'click') {
            $result = $this->attendanceService->processClickScan(
                $user,
                $request->input('location_id'),
                (float) $request->input('gps_lat'),
                (float) $request->input('gps_lng'),
                $request->input('gps_accuracy') ? (float) $request->input('gps_accuracy') : null,
                $deviceFingerprint,
                $request->ip()
            );
        } else {
            $result = $this->attendanceService->processScan(
                $user,
                $request->input('barcode'),
                (float) $request->input('gps_lat'),
                (float) $request->input('gps_lng'),
                $request->input('gps_accuracy') ? (float) $request->input('gps_accuracy') : null,
                $deviceFingerprint,
                $request->ip()
            );
        }

        if (!$result['success']) {
            return response()->json($result, 400);
        }

        return response()->json($result);
    }

    /**
     * Get today's attendance summary for current user.
     */
    public function today(Request $request): JsonResponse
    {
        $user = $request->user();
        $summary = $this->attendanceService->getTodaySummary($user);

        return response()->json([
            'success' => true,
            'data' => $summary,
        ]);
    }

    /**
     * Get attendance history for current user.
     */
    public function history(Request $request): JsonResponse
    {
        $request->validate([
            'start_date' => 'nullable|date',
            'end_date' => 'nullable|date|after_or_equal:start_date',
            'per_page' => 'nullable|integer|min:1|max:100',
        ]);

        $user = $request->user();
        $startDate = $request->input('start_date', now()->startOfMonth()->toDateString());
        $endDate = $request->input('end_date', now()->toDateString());
        $perPage = $request->input('per_page', 15);

        $attendances = Attendance::where('user_id', $user->id)
            ->whereDate('scan_time', '>=', $startDate)
            ->whereDate('scan_time', '<=', $endDate)
            ->with('location')
            ->orderBy('scan_time', 'desc')
            ->paginate($perPage);

        return response()->json([
            'success' => true,
            'data' => $attendances,
        ]);
    }

    /**
     * Get monthly summary for current user.
     */
    public function monthlySummary(Request $request): JsonResponse
    {
        $request->validate([
            'month' => 'nullable|integer|between:1,12',
            'year' => 'nullable|integer|min:2020',
        ]);

        $user = $request->user();
        $month = $request->input('month', now()->month);
        $year = $request->input('year', now()->year);

        $startDate = Carbon::create($year, $month, 1)->startOfMonth();
        $endDate = $startDate->copy()->endOfMonth();

        $attendances = Attendance::where('user_id', $user->id)
            ->whereDate('scan_time', '>=', $startDate)
            ->whereDate('scan_time', '<=', $endDate)
            ->get();

        // Group attendances by date and calculate work minutes for each day
        $groupedByDate = $attendances->groupBy(fn($a) => $a->scan_time->toDateString());
        
        $totalWorkMinutes = 0;
        foreach ($groupedByDate as $date => $dayAttendances) {
            $checkIn = $dayAttendances->where('check_type', 'IN')
                ->sortBy('scan_time')
                ->first();
            $checkOut = $dayAttendances->where('check_type', 'OUT')
                ->sortByDesc('scan_time')
                ->first();
            
            if ($checkIn && $checkOut) {
                $totalWorkMinutes += $checkOut->scan_time->diffInMinutes($checkIn->scan_time);
            }
        }

        $summary = [
            'month' => $month,
            'year' => $year,
            'total_days' => $endDate->day,
            'present_days' => $attendances->where('check_type', 'IN')
                ->whereIn('status', ['ON_TIME', 'LATE', 'EARLY'])
                ->groupBy(fn($a) => $a->scan_time->toDateString())
                ->count(),
            'absent_days' => $attendances->where('status', 'ABSENT')->count(),
            'late_days' => $attendances->where('status', 'LATE')->count(),
            'total_work_minutes' => $totalWorkMinutes,
            'total_overtime_minutes' => $attendances->sum('overtime_min'),
            'total_late_minutes' => $attendances->sum('late_min'),
        ];

        return response()->json([
            'success' => true,
            'data' => $summary,
        ]);
    }

    /**
     * Submit manual attendance request.
     */
    public function manualRequest(Request $request): JsonResponse
    {
        $requireRequestPhoto = filter_var(
            \App\Models\AppSetting::get('require_request_photo', false),
            FILTER_VALIDATE_BOOLEAN
        );

        $request->validate([
            'location_id' => 'required|exists:locations,id',
            'check_type' => 'required|in:IN,OUT',
            'request_time' => 'required|date',
            'reason' => 'required|string|min:10|max:500',
            'gps_lat' => 'nullable|numeric|between:-90,90',
            'gps_lng' => 'nullable|numeric|between:-180,180',
            'gps_accuracy' => 'nullable|numeric|min:0',
            'photo' => ($requireRequestPhoto ? 'required' : 'nullable') . '|image|max:5120', // 5MB max
            'failure_reason' => 'nullable|string|max:255',
            'device_fingerprint' => 'nullable|string|max:64',
            'screen_resolution' => 'nullable|string|max:20',
            'timezone' => 'nullable|string|max:50',
            'canvas_fingerprint' => 'nullable|string',
        ]);

        $user = $request->user();

        // Validate IP whitelist
        if (!$this->ipValidationService->isAllowed($request->ip())) {
            return response()->json([
                'success' => false,
                'error' => 'Attendance request not allowed from this IP address',
                'ip_address' => $request->ip(),
            ], 403);
        }

        // Check if user can make manual requests
        if (!$user->can('requests.create')) {
            return response()->json([
                'success' => false,
                'error' => 'Unauthorized to make manual requests',
            ], 403);
        }

        // Enforce device lock on manual attendance requests when enabled
        $deviceFingerprint = $request->input('device_fingerprint') ?: $request->header('X-Device-Fingerprint');
        if ($this->deviceService->isDeviceRegistrationEnabled()) {
            if (!$deviceFingerprint) {
                return response()->json([
                    'success' => false,
                    'error' => 'Device identification is required. Please refresh and try again.',
                ], 400);
            }

            $deviceInfo = $this->deviceService->getDeviceInfo($request);
            $deviceResult = $this->deviceService->registerOrValidateDevice(
                $user,
                $deviceFingerprint,
                $deviceInfo
            );

            if (!$deviceResult['valid']) {
                return response()->json([
                    'success' => false,
                    'error' => $deviceResult['error'],
                ], 400);
            }
        }

        // Handle photo upload
        $photoPath = null;
        if ($request->hasFile('photo')) {
            $photoPath = $request->file('photo')->store('attendance-photos', 'public');
        }

        $attendanceRequest = $this->attendanceService->createManualRequest(
            $user,
            $request->input('location_id'),
            $request->input('check_type'),
            Carbon::parse($request->input('request_time')),
            $request->input('reason'),
            $request->input('gps_lat') ? (float) $request->input('gps_lat') : null,
            $request->input('gps_lng') ? (float) $request->input('gps_lng') : null,
            $request->input('gps_accuracy') ? (float) $request->input('gps_accuracy') : null,
            $photoPath,
            $request->input('failure_reason'),
            $request->ip()
        );

        return response()->json([
            'success' => true,
            'message' => 'Manual attendance request submitted',
            'data' => $attendanceRequest,
        ], 201);
    }

    /**
     * Get user's manual requests.
     */
    public function myRequests(Request $request): JsonResponse
    {
        $request->validate([
            'status' => 'nullable|in:PENDING,APPROVED,REJECTED',
            'per_page' => 'nullable|integer|min:1|max:100',
        ]);

        $user = $request->user();
        $perPage = $request->input('per_page', 15);

        $query = AttendanceRequest::where('user_id', $user->id)
            ->with(['location', 'reviewer']);

        if ($request->has('status')) {
            $query->where('status', $request->input('status'));
        }

        $requests = $query->orderBy('created_at', 'desc')->paginate($perPage);

        return response()->json([
            'success' => true,
            'data' => $requests,
        ]);
    }

    /**
     * Get available locations for attendance.
     */
    public function locations(): JsonResponse
    {
        $locations = Location::where('is_active', true)
            ->select('id', 'code', 'name', 'latitude', 'longitude', 'allowed_radius_m', 'timezone')
            ->get();

        return response()->json([
            'success' => true,
            'data' => $locations,
        ]);
    }

    /**
     * Get user's schedules.
     */
    public function mySchedules(Request $request): JsonResponse
    {
        $user = $request->user();
        
        $schedules = $user->schedules()
            ->with('shift')
            ->orderBy('start_date', 'desc')
            ->get()
            ->map(function ($schedule) {
                $today = Carbon::today();
                $startDate = Carbon::parse($schedule->start_date);
                $endDate = $schedule->end_date ? Carbon::parse($schedule->end_date) : null;
                
                // Determine schedule status
                $status = 'upcoming';
                if ($startDate->lte($today) && (!$endDate || $endDate->gte($today))) {
                    $status = 'active';
                } elseif ($endDate && $endDate->lt($today)) {
                    $status = 'expired';
                }
                
                return [
                    'id' => $schedule->id,
                    'shift' => $schedule->shift ? [
                        'id' => $schedule->shift->id,
                        'code' => $schedule->shift->code,
                        'name' => $schedule->shift->name,
                        'start_time' => $schedule->shift->start_time->format('H:i:s'),
                        'end_time' => $schedule->shift->end_time->format('H:i:s'),
                        'late_after_min' => $schedule->shift->late_after_min,
                    ] : null,
                    'start_date' => $schedule->start_date->format('Y-m-d'),
                    'end_date' => $schedule->end_date?->format('Y-m-d'),
                    'status' => $status,
                ];
            });

        // Get current active schedule
        $activeSchedule = $schedules->firstWhere('status', 'active');

        return response()->json([
            'success' => true,
            'data' => [
                'active_schedule' => $activeSchedule,
                'schedules' => $schedules,
            ],
        ]);
    }

    /**
     * Submit overtime reason for a specific attendance.
     */
    public function submitOvertimeReason(Request $request, Attendance $attendance): JsonResponse
    {
        $request->validate([
            'overtime_reason' => 'required|string|max:1000',
        ]);

        $user = $request->user();

        // Ensure the attendance belongs to the user
        if ($attendance->user_id !== $user->id) {
            return response()->json([
                'success' => false,
                'error' => 'Unauthorized access to this attendance record',
            ], 403);
        }

        $attendance->update([
            'overtime_reason' => $request->input('overtime_reason'),
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Overtime reason submitted successfully',
        ]);
    }
}
