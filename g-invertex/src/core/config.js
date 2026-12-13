// =========================================================================
// Phiên bản ứng dụng — chỉ sửa ở đây (hiện trong Cài đặt và trong file dự án / sao lưu).
export const APP_VERSION = '16.0.0';

// 0. CẤU HÌNH GOOGLE DRIVE SYNC (v9)
// Dán OAuth 2.0 Client ID của bạn từ Google Cloud Console vào dòng dưới đây
// khi triển khai lên Vercel / Firebase Hosting:
// =========================================================================
export const DEFAULT_GOOGLE_CLIENT_ID = "85277612803-74igjl243hu52vmv6ba79uhd39hmat0b.apps.googleusercontent.com";
export const GOOGLE_DRIVE_SCOPES = "https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.appdata openid email profile";
export const DRIVE_FOLDER_NAME = "G-InverTeX";

