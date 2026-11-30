/**
 * Xin Cloudinary bản ảnh vừa đủ hiển thị thay vì ảnh gốc.
 *
 * 30/11/2026: Cloudinary gói Free đã dùng 20,4/25 credit trong 30 ngày. Web Admin
 * tải ảnh gốc (ảnh chụp màn hình PNG 3–8 MB, ảnh chấm công, ảnh đại diện) cho
 * cả những ô 36–72 px trong bảng — khoảng 2 GB băng thông/tháng. Cloudinary thu
 * nhỏ + đổi sang JPEG ngay trên link (chèn biến đổi sau `/image/upload/`), bản
 * đã tạo được giữ sẵn ở CDN.
 *
 * Dùng ĐÚNG hai biến đổi giống app điện thoại (kpi_mobile core/utils/anh_cloudinary.dart):
 * cùng một ảnh thì web và app dùng chung bản đã tạo — mỗi biến đổi mới tốn
 * thêm credit. Đo trên ảnh thực chiến 4 MB: thu nhỏ 8 KB, xem lớn 239 KB.
 *
 * Link không phải ảnh Cloudinary (S3, ảnh QR, blob: lúc chọn ảnh tải lên) giữ nguyên.
 */

/** Ô ảnh nhỏ, ảnh đại diện (≤ 72 px, màn hình 2–3x). */
export const BIEN_DOI_THU_NHO = 'c_fill,w_200,h_200,q_auto,f_jpg';

/** Ảnh trong khung chi tiết / xem phóng to: không phóng to ảnh nhỏ, ảnh chụp màn hình giữ nét. */
export const BIEN_DOI_XEM_LON = 'c_limit,w_1280,q_auto,f_jpg';

const MOC = '/image/upload/';

const chen = (url, bienDoi) => {
  if (typeof url !== 'string' || !url.startsWith('https://res.cloudinary.com/')) return url;
  const i = url.indexOf(MOC);
  if (i < 0) return url;
  const sau = url.slice(i + MOC.length);
  // Link đã có biến đổi (c_…, w_…) thì không chèn thêm lần nữa
  if (/^[a-z]{1,3}_[^/]*\//.test(sau)) return url;
  return `${url.slice(0, i + MOC.length)}${bienDoi}/${sau}`;
};

export const anhThuNho = (url) => chen(url, BIEN_DOI_THU_NHO);
export const anhXemLon = (url) => chen(url, BIEN_DOI_XEM_LON);
