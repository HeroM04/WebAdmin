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

  // 15/12/2026: máy chủ tự làm bản thu nhỏ lúc tải lên — không tốn lượt biến đổi
  it('ảnh có bản thu nhỏ tự làm (đuôi _g) → lấy bản _t.jpg, xem lớn bằng ảnh gốc — giống app', () => {
    const moi = 'https://res.cloudinary.com/dckyblfat/image/upload/v1797320000/kpi-system/0f1e2d3c-aaaa-3bbb-8ccc-123456789abc_g.jpg';
    expect(anhThuNho(moi)).toBe('https://res.cloudinary.com/dckyblfat/image/upload/v1/kpi-system/0f1e2d3c-aaaa-3bbb-8ccc-123456789abc_t.jpg');
    expect(anhXemLon(moi)).toBe(moi);
    expect(anhThuNho('https://res.cloudinary.com/x/image/upload/v9/kpi-system/ab_g.png'))
      .toBe('https://res.cloudinary.com/x/image/upload/v1/kpi-system/ab_t.jpg');
  });

  it('tên có "_g" ở giữa hay link đã chèn biến đổi → không nhầm', () => {
    expect(anhThuNho('https://res.cloudinary.com/x/image/upload/v9/kpi-system/ab_gc.jpg'))
      .toBe('https://res.cloudinary.com/x/image/upload/c_fill,w_200,h_200,q_auto,f_jpg/v9/kpi-system/ab_gc.jpg');
    const daBienDoi = 'https://res.cloudinary.com/x/image/upload/c_fill,w_200,h_200,q_auto,f_jpg/v9/kpi-system/ab_g.jpg';
    expect(anhThuNho(daBienDoi)).toBe(daBienDoi);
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
