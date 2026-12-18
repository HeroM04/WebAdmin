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
 * 15/12/2026: mỗi bản Cloudinary tự thu nhỏ vẫn tốn 1 lượt biến đổi (~5.000
 * lượt/tháng ≈ 5 credit). Ảnh tải lên từ nay máy chủ nén sẵn và tự làm kèm bản
 * thu nhỏ 200×200: tên ảnh gốc có đuôi `_g`, bản thu nhỏ cùng tên đuôi `_t.jpg`.
 * Những ảnh này lấy thẳng, không nhờ Cloudinary biến đổi nữa. Phải khớp với app
 * (kpi_mobile core/utils/anh_cloudinary.dart) và máy chủ (CloudinaryService.DUOI_CO_THU_NHO).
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

/** Ảnh gốc đã có bản thu nhỏ do máy chủ tự làm: `…/image/upload/v123/<tên>_g.<đuôi>`; link đã chèn biến đổi thì không tính. */
const CO_THU_NHO_RIENG =
  /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(?![a-z]{1,3}_[^/]*\/)(?:v\d+\/)?([^?#]+)_g\.[A-Za-z0-9]+$/;

/**
 * 18/12/2026: ảnh mới lưu trên Cloudflare R2 (máy chủ KhoAnhR2), link dạng
 * `https://<tên miền R2>/kpi-system/<tên>_g.<đuôi>`, bản thu nhỏ `<tên>_t.jpg` cạnh bên.
 * R2 không biến đổi ảnh được: xem lớn thì lấy thẳng ảnh gốc (đã nén ≤ 1920 px).
 */
const R2_CO_THU_NHO = /^(https:\/\/(?!res\.cloudinary\.com\/)[^/?#]+\/kpi-system\/[^?#/]+)_g\.[A-Za-z0-9]+$/;

export const anhThuNho = (url) => {
  const m = typeof url === 'string' ? CO_THU_NHO_RIENG.exec(url) : null;
  // Không biết số phiên bản của bản thu nhỏ: Cloudinary nhận "v1" cho mọi ảnh
  if (m) return `${m[1]}v1/${m[2]}_t.jpg`;
  const r2 = typeof url === 'string' ? R2_CO_THU_NHO.exec(url) : null;
  if (r2) return `${r2[1]}_t.jpg`;
  return chen(url, BIEN_DOI_THU_NHO);
};

export const anhXemLon = (url) => {
  // Ảnh gốc đã được máy chủ nén (JPEG ≤ 1920 px): xem thẳng, khỏi tốn lượt biến đổi
  if (typeof url === 'string' && CO_THU_NHO_RIENG.test(url)) return url;
  return chen(url, BIEN_DOI_XEM_LON);
};
