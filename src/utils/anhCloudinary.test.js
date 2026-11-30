import { describe, it, expect } from 'vitest';
import { anhThuNho, anhXemLon } from './anhCloudinary';

const goc = 'https://res.cloudinary.com/dckyblfat/image/upload/v1793713206/kpi-system/78f0c9e1.png';

describe('ảnh Cloudinary vừa đủ hiển thị', () => {
  it('chèn biến đổi ngay sau /image/upload/ — giống hệt app để dùng chung bản đã tạo', () => {
    expect(anhThuNho(goc)).toBe('https://res.cloudinary.com/dckyblfat/image/upload/c_fill,w_200,h_200,q_auto,f_jpg/v1793713206/kpi-system/78f0c9e1.png');
    expect(anhXemLon(goc)).toBe('https://res.cloudinary.com/dckyblfat/image/upload/c_limit,w_1280,q_auto,f_jpg/v1793713206/kpi-system/78f0c9e1.png');
  });

  it('đã có biến đổi thì không chèn lần nữa', () => {
    const mot = anhThuNho(goc);
    expect(anhThuNho(mot)).toBe(mot);
    expect(anhXemLon(mot)).toBe(mot);
  });

  it('không phải ảnh Cloudinary, rỗng, chưa có → giữ nguyên', () => {
    const s3 = 'https://kpi.s3.ap-southeast-1.amazonaws.com/a.png?X-Amz-Signature=x';
    expect(anhThuNho(s3)).toBe(s3);
    expect(anhThuNho('blob:http://localhost/abc')).toBe('blob:http://localhost/abc');
    expect(anhThuNho('')).toBe('');
    expect(anhThuNho(undefined)).toBeUndefined();
    expect(anhXemLon(null)).toBeNull();
  });
});
