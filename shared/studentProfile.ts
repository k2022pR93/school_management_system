export const REGISTRATION_STATUSES = ['Pending', 'Approved', 'Rejected', 'Transferred', 'Re-admitted'] as const;
export const REGISTRATION_TYPES = ['New', 'Transfer', 'Re-admission'] as const;
export const STUDENT_CATEGORIES = ['General', 'OBC', 'SC', 'ST'] as const;
export const GENDERS = ['Male', 'Female', 'Other'] as const;
export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;
export const REG_FEE_STATUSES = ['Pending', 'Paid', 'Waived'] as const;
export const PAYMENT_MODES = ['Cash', 'UPI', 'Card', 'Bank Transfer', 'Cheque', 'Waived'] as const;

export type DocType =
 | 'photo'
 | 'birth_certificate'
 | 'transfer_certificate'
 | 'aadhaar_id'
 | 'address_proof'
 | 'previous_marksheet'
 | 'medical_certificate'
 | 'caste_certificate'
 | 'other';

export const DOCUMENT_TYPES: { value: DocType; label: string; accept: string; required?: boolean }[] = [
 { value: 'photo', label: 'Student Photo', accept: 'image/jpeg,image/png,image/webp', required: true },
 { value: 'birth_certificate', label: 'Birth Certificate', accept: 'application/pdf,image/jpeg,image/png,image/webp', required: true },
 { value: 'transfer_certificate', label: 'Transfer Certificate (TC)', accept: 'application/pdf,image/jpeg,image/png,image/webp' },
 { value: 'aadhaar_id', label: 'Aadhaar / Government ID', accept: 'application/pdf,image/jpeg,image/png,image/webp' },
 { value: 'address_proof', label: 'Address Proof', accept: 'application/pdf,image/jpeg,image/png,image/webp' },
 { value: 'previous_marksheet', label: 'Previous Marksheet', accept: 'application/pdf,image/jpeg,image/png,image/webp' },
 { value: 'medical_certificate', label: 'Medical Certificate', accept: 'application/pdf,image/jpeg,image/png,image/webp' },
 { value: 'caste_certificate', label: 'Caste / Category Certificate', accept: 'application/pdf,image/jpeg,image/png,image/webp' },
 { value: 'other', label: 'Other Document', accept: 'application/pdf,image/jpeg,image/png,image/webp' }
];

export const STUDENT_EXTRA_KEYS = [
 'admissionNo', 'registrationType', 'registrationStatus', 'academicYear', 'section',
 'firstName', 'middleName', 'lastName', 'dateOfBirth', 'gender', 'bloodGroup',
 'nationality', 'motherTongue', 'phone', 'aadhaarNo',
 'category', 'caste', 'religion',
 'fatherName', 'fatherPhone', 'fatherOccupation', 'fatherEmail',
 'motherName', 'motherPhone', 'motherOccupation', 'motherEmail',
 'guardianName', 'guardianRelation', 'guardianPhone',
 'currentAddress', 'permanentAddress', 'city', 'state', 'postalCode', 'country',
 'previousSchool', 'previousClass', 'previousBoard', 'tcNumber', 'tcDate', 'previousPercentage',
 'emergencyContactName', 'emergencyContactRelation', 'emergencyContactPhone',
 'allergies', 'medicalConditions', 'medications', 'doctorName', 'doctorPhone',
 'regFeeAmount', 'regFeeStatus', 'regFeeReceiptNo', 'regFeePaidDate', 'regFeePaymentMode',
 'reviewNote', 'reviewedBy', 'reviewedAt',
 'transferSchool', 'transferDate', 'transferReason'
] as const;

export interface StudentDocument {
 id: string;
 studentId: string;
 docType: DocType;
 label: string;
 fileName: string;
 mimeType: string;
 fileSize: number;
 uploadedBy: string;
 uploadedAt: string;
}

export interface StudentHistoryEntry {
 id: string;
 studentId: string;
 action: string;
 details: string;
 previousStatus: string;
 newStatus: string;
 performedBy: string;
 createdAt: string;
}

export interface DuplicateStudentMatch {
 id: string;
 admissionNo: string;
 name: string;
 email: string;
 dateOfBirth: string;
 status: string;
 registrationStatus: string;
 reasons: string[];
}

export function buildFullName(first: string, middle: string, last: string): string {
 return [first, middle, last].map(s => s.trim()).filter(Boolean).join(' ');
}

export function formatAdmissionNumber(academicYear: string, seq: number): string {
 const year = /^\d{4}/.test(academicYear) ? academicYear.slice(0, 4) : String(new Date().getFullYear());
 return `ADM-${year}-${String(seq).padStart(4, '0')}`;
}

export function formatFileSize(bytes: number): string {
 if (!Number.isFinite(bytes) || bytes < 1024) return `${bytes} B`;
 if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
 return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function docTypeLabel(type: string): string {
 return DOCUMENT_TYPES.find(d => d.value === type)?.label || 'Other Document';
}
