export const VEHICLE_TYPES = ['Bus', 'Mini Bus', 'Van', 'Cab'] as const;
export const VEHICLE_STATUSES = ['Active', 'Maintenance', 'Inactive'] as const;
export const DRIVER_STATUSES = ['Active', 'On Leave', 'Inactive'] as const;
export const VEHICLE_DOC_TYPES = ['RC', 'Insurance', 'PUC / Pollution', 'Fitness', 'Permit', 'Road Tax', 'Other'] as const;
export const MAINTENANCE_TYPES = ['Routine Service', 'Repair', 'Tyres', 'Battery', 'Fuel', 'Inspection', 'Other'] as const;
export const BUS_ALERT_CATEGORIES = ['Boarding', 'Dropped', 'Delayed', 'Route Change', 'Breakdown', 'General'] as const;

export interface TransportDriverRow {
 id: string;
 name: string;
 phone: string;
 licenseNo: string;
 licenseExpiry: string;
 emergencyContact: string;
 address: string;
 status: (typeof DRIVER_STATUSES)[number];
}

export interface TransportVehicleRow {
 id: string;
 vehicleNo: string;
 vehicleType: (typeof VEHICLE_TYPES)[number];
 model: string;
 year: string;
 capacity: number;
 gpsDeviceId: string;
 gpsKeyPreview: string;
 assignedDriverId: string | null;
 status: (typeof VEHICLE_STATUSES)[number];
 lastLat: number | null;
 lastLng: number | null;
 lastSpeed: number | null;
 lastGpsAt: string;
}

export interface TransportRouteRow {
 id: string;
 routeName: string;
 routeCode: string;
 vehicleId: string | null;
 driverId: string | null;
 startPoint: string;
 endPoint: string;
 morningTime: string;
 afternoonTime: string;
 monthlyFee: number;
 status: 'Active' | 'Inactive';
 stopCount?: number;
 assignedCount?: number;
}

export interface TransportStopRow {
 id: string;
 routeId: string;
 stopName: string;
 pickupTime: string;
 dropTime: string;
 landmark: string;
 stopOrder: number;
 monthlyFee: number | null;
}

export interface TransportAssignmentRow {
 id: string;
 studentId: string;
 studentName?: string;
 classId?: string;
 parentName?: string;
 phone?: string;
 routeId: string;
 routeName?: string;
 stopId: string | null;
 stopName?: string;
 pickupTime?: string;
 dropTime?: string;
 monthlyFee: number;
 startDate: string;
 status: 'Active' | 'Paused' | 'Cancelled';
}

export interface TransportFeeRow {
 id: string;
 assignmentId: string | null;
 studentId: string;
 studentName?: string;
 routeName?: string;
 month: string;
 amount: number;
 status: 'Pending' | 'Paid';
 paidDate: string;
 paymentMode: string;
 receiptRef: string;
}

export interface TransportDocRow {
 id: string;
 vehicleId: string;
 vehicleNo?: string;
 docType: (typeof VEHICLE_DOC_TYPES)[number];
 docNumber: string;
 issueDate: string;
 expiryDate: string;
 fileName: string;
 mimeType: string;
 fileSize: number;
 notes: string;
}

export interface TransportMaintenanceRow {
 id: string;
 vehicleId: string;
 vehicleNo?: string;
 serviceDate: string;
 maintenanceType: (typeof MAINTENANCE_TYPES)[number];
 description: string;
 vendor: string;
 cost: number;
 odometerKm: number;
 nextServiceDate: string;
 status: 'Scheduled' | 'Completed';
}

export interface TransportGpsLogRow {
 id: string;
 vehicleId: string;
 vehicleNo?: string;
 latitude: number;
 longitude: number;
 speedKmh: number;
 statusNote: string;
 recordedAt: string;
}

export interface TransportNotificationRow {
 id: string;
 routeId: string | null;
 studentId: string | null;
 studentName?: string;
 recipientName: string;
 phone: string;
 category: (typeof BUS_ALERT_CATEGORIES)[number];
 message: string;
 provider: string;
 status: 'Sent' | 'Queued' | 'Failed';
 sentBy: string;
 createdAt: string;
}

export function docExpiryStatus(expiryDate: string, today: string): 'Valid' | 'Expiring Soon' | 'Expired' | 'Unknown' {
 if (!/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) return 'Unknown';
 const exp = new Date(expiryDate + 'T12:00:00').getTime();
 const now = new Date(today + 'T12:00:00').getTime();
 if (Number.isNaN(exp) || Number.isNaN(now)) return 'Unknown';
 const diffDays = Math.floor((exp - now) / (24 * 60 * 60 * 1000));
 if (diffDays < 0) return 'Expired';
 if (diffDays <= 30) return 'Expiring Soon';
 return 'Valid';
}

export function mapPinUrl(lat: number, lng: number): string {
 return `https://www.openstreetmap.org/?mlat=${encodeURIComponent(lat)}&mlon=${encodeURIComponent(lng)}#map=15/${encodeURIComponent(lat)}/${encodeURIComponent(lng)}`;
}
