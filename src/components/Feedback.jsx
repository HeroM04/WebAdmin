import { useContext, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { anhThuNho, anhXemLon } from '../utils/anhCloudinary';
import { List, Avatar, Button, Input, Space, Tag, notification, message, Select, Rate, DatePicker, Image } from 'antd';
import { 
  MessageOutlined, SendOutlined,
  CheckCircleOutlined, ClockCircleOutlined, SmileOutlined, ToolOutlined,
  BuildOutlined, DollarOutlined, ExclamationCircleOutlined, DeleteOutlined, LinkOutlined,
  PaperClipOutlined, CloseOutlined
} from '@ant-design/icons';
import { AppContext } from '../context/AppContext';
import { apiClient } from '../utils/apiClient';
import { khopTen, khopNgay, doiKhoang } from '../utils/locBang';
import { DaiSoLieu } from './ui/DaiSoLieu';

// Khiếu nại gửi từ hộp chi tiết một bài trong app mang kèm loại + mã bài
// (fb.mucLoai, fb.mucId) và máy chủ trả tóm tắt bài đó (fb.muc). Mỗi loại: đường
// duyệt và nhóm dữ liệu cần tải lại sau khi duyệt.
const DUYET_LAI = {
  CHAM_CONG: { duyet: (muc) => apiClient.put(laChiTinhCong(muc)
    ? `/attendance/${muc.id}/chi-tinh-cong?cheDo=BO`
    : `/attendance/${muc.id}/status?status=APPROVED`, {}), nhom: 'attendance' },
  THUC_CHIEN: { duyet: (muc) => apiClient.put(`/field-battle/${muc.id}/approve`, {}), nhom: 'meetings' },
  // Buổi học nhóm: "duyệt lại" = điểm danh tay cho người khiếu nại (cộng điểm như quét mã)
  DAO_TAO_NHOM: { duyet: (muc, fb) => apiClient.post(`/training-sessions/${muc.id}/attendees/${fb.senderId}`, {}), nhom: 'training' },
  DAO_TAO_1_1: { duyet: (muc) => apiClient.put(`/training/1-on-1/${muc.id}/approve`, {}), nhom: 'oneOnOne' },
  BAI_DANG: { duyet: (muc) => apiClient.put(`/social-posts/${muc.id}/approve`, {}), nhom: 'posts' },
  CHOT_CAN: { duyet: (muc) => apiClient.put(`/deals/${muc.id}/approve`, {}), nhom: 'deals' },
};

/** Các mục để lọc khiếu nại, theo thứ tự trên app. */
const CAC_MUC = [
  { loai: 'CHAM_CONG', ten: 'Chấm công' },
  { loai: 'THUC_CHIEN', ten: 'Thực chiến' },
  { loai: 'DAO_TAO_NHOM', ten: 'Đào tạo' },
  { loai: 'DAO_TAO_1_1', ten: 'Đào tạo 1-1' },
  { loai: 'BAI_DANG', ten: 'Bài đăng' },
  { loai: 'CHOT_CAN', ten: 'Chốt căn' },
];
const tenMuc = (loai) => CAC_MUC.find(m => m.loai === loai)?.ten || loai;
/** Bản app build sớm gửi "DAO_TAO" cho đào tạo 1-1. */
const loaiCua = (fb) => (fb.mucLoai === 'DAO_TAO' ? 'DAO_TAO_1_1' : fb.mucLoai);

const TRANG_THAI_BAI = {
  APPROVED: { chu: 'Đã duyệt', mau: 'success' },
  REJECTED: { chu: 'Từ chối', mau: 'error' },
  PENDING: { chu: 'Chờ duyệt', mau: 'warning' },
};

const ngayGio = (iso) => {
  const d = iso ? new Date(iso) : null;
  if (!d || isNaN(d)) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())} ${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
};

/** Chấm công "chỉ tính công" (0 điểm / tính muộn): duyệt lại = bỏ chế độ đó. */
const laChiTinhCong = (muc) => muc?.loai === 'CHAM_CONG' && !!muc?.chiTinhCong;

/**
 * Bài còn cần Nhân sự bấm duyệt lại: chưa được duyệt, chấm công đang chỉ tính
 * công, hoặc buổi đào tạo mà người khiếu nại chưa có tên điểm danh.
 */
const canDuyetLai = (muc) => {
  if (!muc) return false;
  if (muc.loai === 'DAO_TAO_NHOM') return muc.daDu === false && muc.trangThai !== 'CANCELLED';
  return muc.trangThai !== 'APPROVED' || laChiTinhCong(muc);
};

/**
 * Bài nhân sự chọn nhầm mục: đổi ngay khi duyệt lại khiếu nại, một lần lưu
 * (máy chủ cộng / tính lại điểm theo mục mới).
 *   - Bài đăng: "Video xây kênh" ↔ "Bài đăng / Story" (cùng 5đ).
 *   - Thực chiến: "Gặp khách" (10đ) ↔ "Hỗ trợ khách" (5đ).
 * hienTai: máy chủ bản cũ chưa gửi trường riêng thì đọc từ dòng thongTin.
 */
const DOI_MUC = {
  BAI_DANG: {
    ten: { POST: 'Bài đăng / Story', VIDEO: 'Video xây kênh' },
    hienTai: (muc) => muc?.dang || (/Dạng: VIDEO/.test(muc?.thongTin || '') ? 'VIDEO' : 'POST'),
    luu: (muc, moi, duyet) => apiClient.put(`/social-posts/${muc.id}`,
      duyet ? { contentType: moi, status: 'APPROVED' } : { contentType: moi }),
  },
  THUC_CHIEN: {
    ten: { MEETING: 'Gặp khách', SUPPORT: 'Hỗ trợ khách' },
    diem: { MEETING: 10, SUPPORT: 5 },
    hienTai: (muc) => muc?.loaiThucChien || (/Loại: Hỗ trợ/.test(muc?.thongTin || '') ? 'SUPPORT' : 'MEETING'),
    luu: (muc, moi, duyet) => apiClient.put(`/field-battle/${muc.id}`,
      duyet ? { battleType: moi, status: 'APPROVED' } : { battleType: moi }),
  },
};

/** Chữ trên nút và câu trả lời mặc định, theo loại bài. `mucMoi`: mục Admin chọn khác mục đang lưu. */
const nhanNut = (muc, mucMoi) => {
  if (mucMoi) {
    const doi = muc.loai === 'THUC_CHIEN' ? 'Đổi loại' : 'Đổi dạng';
    return canDuyetLai(muc) ? `${doi}, duyệt & trả lời` : `${doi} & trả lời`;
  }
  if (!canDuyetLai(muc)) return 'Đóng khiếu nại';
  if (muc.loai === 'DAO_TAO_NHOM') return 'Ghi nhận đã dự & trả lời';
  if (laChiTinhCong(muc)) return 'Bỏ chỉ tính công & trả lời';
  return 'Duyệt lại & trả lời';
};
const traLoiMacDinh = (muc, mucMoi) => {
  const bai = `${muc.tenLoai}${muc.loai === 'DAO_TAO_NHOM' && muc.noiDung ? ` "${muc.noiDung}"` : ''} ${ngayGio(muc.guiLuc)}`;
  if (mucMoi) {
    const cach = DOI_MUC[muc.loai];
    const ten = `"${cach.ten[mucMoi]}"${cach.diem ? ` (${cach.diem[mucMoi]}đ)` : ''}`;
    if (canDuyetLai(muc)) return `Đã chuyển ${bai} sang ${ten} và duyệt. Điểm đã được cộng.`;
    return cach.diem ? `Đã chuyển ${bai} sang ${ten}, điểm đã tính lại theo loại mới.` : `Đã chuyển ${bai} sang ${ten}.`;
  }
  if (!canDuyetLai(muc)) {
    // Chấm công đã duyệt bị khiếu nại vì giờ sai / tính muộn / thiếu lượt ra:
    // sửa ở trang Chấm công, câu mặc định không nói "điểm đã cộng"
    if (muc.loai === 'CHAM_CONG') return `Nhân sự đã xem lại ${bai}.`;
    if (muc.loai !== 'DAO_TAO_NHOM') return `${bai} đã được duyệt, điểm đã cộng.`;
    return muc.daDu ? `Bạn đã có tên điểm danh ở buổi ${bai}.` : `Buổi ${bai} đã bị hủy nên không điểm danh.`;
  }
  return muc.loai === 'DAO_TAO_NHOM'
    ? `Đã ghi nhận bạn có mặt ở buổi ${bai}.`
    : `Đã duyệt lại ${bai}. Điểm đã được cộng.`;
};

/** Thẻ bài được khiếu nại: ảnh, trạng thái, lý do từ chối, nội dung, link. */
const TheBaiKhieuNai = ({ muc }) => {
  const tt = muc.loai === 'DAO_TAO_NHOM'
    ? (muc.trangThai === 'CANCELLED' ? { chu: 'Buổi đã hủy', mau: 'default' }
      : muc.daDu ? { chu: 'Đã có tên điểm danh', mau: 'success' } : { chu: 'Chưa có tên điểm danh', mau: 'warning' })
    : (TRANG_THAI_BAI[muc.trangThai] || TRANG_THAI_BAI.PENDING);
  return (
    <div style={{
      display: 'flex', gap: 12, padding: '10px 12px', marginBottom: 10,
      border: '1px solid var(--border-color)', borderRadius: 8, background: 'var(--bg-primary, #fff)',
    }}>
      {muc.anh && (
        <Image
          src={anhThuNho(muc.anh)}
          preview={{ src: anhXemLon(muc.anh) }}
          width={72} height={72}
          style={{ objectFit: 'cover', borderRadius: 6, border: '1px solid var(--border-color)', flexShrink: 0 }}
          alt="Ảnh của bài"
        />
      )}
      <div style={{ minWidth: 0, flex: 1, fontSize: 13, lineHeight: 1.5 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <strong style={{ color: '#14365c' }}>{muc.tenLoai} #{muc.id}</strong>
          <span style={{ color: 'var(--text-secondary)', fontSize: 12 }}>
            {muc.loai === 'DAO_TAO_NHOM' ? 'học lúc' : 'gửi'} {ngayGio(muc.guiLuc)}
          </span>
          <Tag color={tt.mau} style={{ margin: 0 }}>{tt.chu}</Tag>
          {laChiTinhCong(muc) && (
            <Tag color="orange" style={{ margin: 0 }}>
              Chỉ tính công{muc.chiTinhCong === 'DI_MUON' ? ' (tính muộn)' : ' (0 điểm)'}
            </Tag>
          )}
        </div>
        {muc.thongTin && <div style={{ color: 'var(--text-secondary)', fontSize: 12 }}>{muc.thongTin}</div>}
        {muc.noiDung && (
          <div style={{ color: 'var(--text-primary)', whiteSpace: 'pre-wrap', maxHeight: 66, overflow: 'hidden' }}>
            {muc.noiDung}
          </div>
        )}
        {muc.trangThai === 'REJECTED' && (
          <div style={{ color: 'var(--danger-color, #dc2626)', fontSize: 12 }}>
            Lý do từ chối: {muc.lyDoTuChoi || '(không ghi)'}
          </div>
        )}
        {laChiTinhCong(muc) && muc.chiTinhCongLyDo && (
          <div style={{ color: '#b45309', fontSize: 12 }}>Lý do chỉ tính công: {muc.chiTinhCongLyDo}</div>
        )}
        {muc.loai === 'CHAM_CONG' && muc.trangThai === 'APPROVED' && !laChiTinhCong(muc) && (
          <div style={{ color: 'var(--text-secondary)', fontSize: 12 }}>
            Giờ sai, bị tính muộn hay thiếu lượt ra: sửa giờ hoặc thêm chấm công tay ở trang{' '}
            <Link to="/admin/cham-cong">Chấm công</Link>, rồi trả lời nhân sự.
          </div>
        )}
        {muc.link && (
          <a href={muc.link} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, wordBreak: 'break-all' }}>
            <LinkOutlined /> {muc.link}
          </a>
        )}
      </div>
    </div>
  );
};

const CATEGORY_CONFIG = {
  'Công cụ làm việc': { icon: <ToolOutlined />, color: 'blue' },
  'Chính sách thưởng': { icon: <DollarOutlined />, color: 'gold' },
  'Cơ sở vật chất': { icon: <BuildOutlined />, color: 'orange' },
  'Tài liệu bán hàng': { icon: <MessageOutlined />, color: 'cyan' },
  'Môi trường làm việc': { icon: <SmileOutlined />, color: 'green' },
  'Khác': { icon: <ExclamationCircleOutlined />, color: 'default' },
};

/** Số ảnh tối đa Admin gửi kèm một lời trả lời (máy chủ cũng chặn ở 5). */
const TOI_DA_ANH_TRA_LOI = 5;

const ANH_LOI = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='72' height='72'><rect width='72' height='72' fill='%23e5e7eb'/><text x='36' y='40' font-size='10' text-anchor='middle' fill='%236b7280'>Lỗi ảnh</text></svg>";

/** Ảnh vừa chọn, chưa gửi: xem trước ngay trên máy, bấm × để bỏ. */
const AnhDaChon = ({ file, onBo }) => {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    const doc = new FileReader();
    let conDung = true;
    doc.onload = () => { if (conDung) setSrc(doc.result); };
    doc.readAsDataURL(file);
    return () => { conDung = false; };
  }, [file]);
  return (
    <div style={{ position: 'relative', width: 52, height: 52 }}>
      {src && (
        <img src={src} alt={file.name}
          style={{ width: 52, height: 52, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--border-color)' }} />
      )}
      <button type="button" onClick={onBo} title="Bỏ ảnh này" aria-label="Bỏ ảnh này"
        style={{
          position: 'absolute', top: -6, right: -6, width: 18, height: 18, padding: 0,
          borderRadius: '50%', border: '1px solid var(--border-color)', background: '#fff',
          cursor: 'pointer', fontSize: 9, lineHeight: '16px', color: 'var(--text-secondary)'
        }}>
        <CloseOutlined />
      </button>
    </div>
  );
};

const laAnh = (f) => f && typeof f.type === 'string' && f.type.startsWith('image/');

export const Feedback = () => {
  const { feedbacks, replyToFeedback, deleteFeedback, currentUser, refresh } = useContext(AppContext);
  const [dangDuyet, setDangDuyet] = useState(null);   // id góp ý đang bấm Duyệt lại
  const [mucFilter, setMucFilter] = useState('ALL');   // chấm công / thực chiến / đào tạo… / chưa gắn bài
  const [replyInputs, setReplyInputs] = useState({});
  const [replyFiles, setReplyFiles] = useState({});    // ảnh Admin chọn / dán để gửi kèm, theo id góp ý
  const [dangGui, setDangGui] = useState(null);         // id góp ý đang gửi trả lời (đưa ảnh lên mất vài giây)
  const [mucChon, setMucChon] = useState({});           // dạng bài đăng / loại thực chiến Admin chọn lại, theo id góp ý
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [dateRange, setDateRange] = useState(null);   // lọc theo ngày gửi góp ý

  // Máy chủ lưu góp ý mới là UNREAD (bản cũ là PENDING), xong là RESOLVED. Trước
  // đây ô thống kê đếm cả UNREAD nhưng bộ lọc "Chờ xử lý" chỉ tìm PENDING → thẻ
  // ghi 16 chờ xử lý mà lọc ra 0. Một hàm chung cho cả hai để không lệch nhau nữa.
  const laChoXuLy = (f) => f.status !== 'RESOLVED';

  // Stats
  const stats = {
    canDuyet: feedbacks.filter(f => laChoXuLy(f) && canDuyetLai(f.muc)).length,
    total: feedbacks.length,
    pending: feedbacks.filter(laChoXuLy).length,
    resolved: feedbacks.filter(f => f.status === 'RESOLVED').length,
    avgRating: feedbacks.length > 0
      ? (feedbacks.reduce((sum, f) => sum + (f.rating || 0), 0) / feedbacks.length).toFixed(1)
      : '0.0'
  };

  const anhCua = (id) => replyFiles[id] || [];

  /** Thêm ảnh từ nút đính kèm hoặc dán (Ctrl+V); quá 5 ảnh thì bỏ phần dư và báo. */
  const themAnh = (id, files) => {
    const anh = Array.from(files || []).filter(laAnh);
    if (anh.length === 0) {
      if (files && files.length) message.warning('Chỉ đính kèm được file ảnh.');
      return;
    }
    const con = TOI_DA_ANH_TRA_LOI - anhCua(id).length;
    if (anh.length > con) message.warning(`Tối đa ${TOI_DA_ANH_TRA_LOI} ảnh cho một lời trả lời.`);
    if (con <= 0) return;
    setReplyFiles(prev => ({ ...prev, [id]: [...(prev[id] || []), ...anh.slice(0, con)] }));
  };

  const boAnh = (id, i) => setReplyFiles(prev => ({ ...prev, [id]: (prev[id] || []).filter((_, j) => j !== i) }));

  const handleReply = async (id) => {
    const replyText = (replyInputs[id] || '').trim();
    const anh = anhCua(id);
    if (!replyText && anh.length === 0) {
      message.error('Vui lòng nhập nội dung phản hồi hoặc đính kèm ảnh!');
      return;
    }
    setDangGui(id);
    try {
      await replyToFeedback(id, replyText, currentUser.name, anh);
      setReplyInputs(prev => ({ ...prev, [id]: '' }));
      setReplyFiles(prev => ({ ...prev, [id]: [] }));
      notification.success({ message: anh.length ? `Đã phản hồi kèm ${anh.length} ảnh!` : 'Đã phản hồi góp ý nhân sự!', duration: 2 });
    } catch (e) {
      message.error(e.message || 'Lỗi hệ thống');
    } finally {
      setDangGui(null);
    }
  };

  /**
   * Duyệt lại đúng bài được khiếu nại rồi đóng khiếu nại bằng lời trả lời (ô
   * trả lời đang gõ, trống thì câu mặc định). Bài đã được duyệt từ trước (duyệt
   * ở trang khác) thì chỉ đóng khiếu nại.
   */
  /** Mục Admin chọn khác mục đang lưu — null nếu không đổi hoặc loại bài không đổi mục được. */
  const mucMoiCua = (fb) => {
    const cach = DOI_MUC[fb.muc?.loai];
    const chon = mucChon[fb.id];
    return cach && chon && chon !== cach.hienTai(fb.muc) ? chon : null;
  };

  const duyetLai = async (fb) => {
    const muc = fb.muc;
    const cach = DUYET_LAI[muc?.loai];
    if (!cach) return;
    const go = (replyInputs[fb.id] || '').trim();
    const mucMoi = mucMoiCua(fb);
    setDangDuyet(fb.id);
    try {
      const traLoi = go || traLoiMacDinh(muc, mucMoi);
      if (mucMoi) {
        // Đổi mục và duyệt trong một lần lưu: máy chủ cộng (hoặc gỡ rồi cộng lại) điểm theo mục mới
        await DOI_MUC[muc.loai].luu(muc, mucMoi, canDuyetLai(muc));
      } else if (canDuyetLai(muc)) await cach.duyet(muc, fb);
      await replyToFeedback(fb.id, traLoi, currentUser?.name, anhCua(fb.id));
      setReplyInputs(prev => ({ ...prev, [fb.id]: '' }));
      setReplyFiles(prev => ({ ...prev, [fb.id]: [] }));
      setMucChon(prev => ({ ...prev, [fb.id]: undefined }));
      refresh?.(cach.nhom, 'kpi').catch?.(() => {});
      notification.success({
        message: mucMoi ? `Đã chuyển sang "${DOI_MUC[muc.loai].ten[mucMoi]}"${canDuyetLai(muc) ? ', duyệt' : ''} và trả lời nhân sự`
          : canDuyetLai(muc) ? 'Đã duyệt lại bài và trả lời nhân sự' : 'Đã đóng khiếu nại',
        duration: 2
      });
    } catch (e) {
      message.error(e.message || 'Không duyệt được bài này');
    } finally {
      setDangDuyet(null);
    }
  };

  const handleDelete = async (id) => {
    try {
      await deleteFeedback(id);
      message.success('Đã xóa góp ý.');
    } catch (e) {
      message.error(e.message || 'Lỗi hệ thống');
    }
  };

  // Filter feedbacks
  const filteredFeedbacks = feedbacks.filter(f => {
    const matchCategory = categoryFilter === 'ALL' || f.category === categoryFilter;
    const matchStatus = statusFilter === 'ALL'
      || (statusFilter === 'PENDING' ? laChoXuLy(f)
        : statusFilter === 'CAN_DUYET' ? (laChoXuLy(f) && canDuyetLai(f.muc))
        : f.status === statusFilter);
    const matchMuc = mucFilter === 'ALL'
      || (mucFilter === 'NONE' ? !f.mucLoai : loaiCua(f) === mucFilter);
    return matchCategory && matchStatus && matchMuc
      && khopTen(search, f.senderFullName, f.senderName, f.content, f.message)
      && khopNgay(dateRange, f.createdAt);
  });

  const allCategories = [...new Set(feedbacks.map(f => f.category).filter(Boolean))];

  // Số khiếu nại CHƯA XỬ LÝ của từng mục, hiện ngay trong ô chọn mục
  const choXuLyCua = (loc) => feedbacks.filter(f => laChoXuLy(f) && loc(f)).length;
  const nhanMuc = (ten, n) => (n > 0 ? `${ten} · ${n} chờ` : ten);

  return (
    <div style={{ padding: 24, maxWidth: 1200, margin: '0 auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
          <h2 style={{ margin: 0, color: 'var(--text-primary)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 12 }}>
            Ý kiến & Góp ý Nhân sự
            <Tag color="orange" style={{ borderRadius: 12 }}>{stats.pending} chờ xử lý</Tag>
          </h2>
        </div>

        {/* Stats Row */}
        <div style={{ marginBottom: 20 }}>
          <DaiSoLieu items={[
            { nhan: 'Tổng góp ý', giaTri: stats.total },
            { nhan: 'Chờ xử lý', giaTri: stats.pending, ton: 'cho' },
            { nhan: 'Bài cần duyệt lại', giaTri: stats.canDuyet, ton: 'cho' },
            { nhan: 'Đã giải quyết', giaTri: stats.resolved, ton: 'dat' },
            { nhan: 'Mức hài lòng trung bình', giaTri: <>{stats.avgRating}<small>/ 5</small></> },
          ]} />
        </div>

        <div className="premium-card" style={{ padding: '16px 20px' }}>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <Input.Search placeholder="Tìm người gửi, nội dung..." allowClear style={{ width: 230 }}
                        onChange={e => setSearch(e.target.value)} />
          <DatePicker.RangePicker placeholder={['Gửi từ ngày', 'Đến ngày']} format="DD/MM/YYYY"
                                 onChange={(dates) => setDateRange(doiKhoang(dates))} style={{ width: 240 }} />
          <Select value={statusFilter} onChange={setStatusFilter} style={{ width: 180 }}
            options={[
              { value: 'ALL', label: 'Tất cả trạng thái' },
              { value: 'PENDING', label: '🟡 Chờ xử lý' },
              { value: 'CAN_DUYET', label: 'Bài cần duyệt lại' },
              { value: 'RESOLVED', label: '🟢 Đã giải quyết' },
            ]} />
          <Select value={mucFilter} onChange={setMucFilter} style={{ width: 190 }}
            options={[
              { value: 'ALL', label: 'Tất cả mục' },
              ...CAC_MUC.map(m => ({ value: m.loai, label: nhanMuc(m.ten, choXuLyCua(f => loaiCua(f) === m.loai)) })),
              { value: 'NONE', label: nhanMuc('Chưa gắn bài', choXuLyCua(f => !f.mucLoai)) },
            ]} />
          <Select value={categoryFilter} onChange={setCategoryFilter} style={{ width: 180 }}
            options={[
              { value: 'ALL', label: 'Tất cả danh mục' },
              ...allCategories.map(c => ({ value: c, label: c }))
            ]} />
          <span style={{ fontSize: 13, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center' }}>
            Hiển thị <strong style={{ color: 'var(--text-primary)', margin: '0 4px' }}>{filteredFeedbacks.length}</strong> / {feedbacks.length} góp ý
          </span>
        </div>
      </div>

      {/* Feedback List */}
      <div className="premium-card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-color)' }}>
          <h3 style={{ margin: 0, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <MessageOutlined style={{ color: 'var(--primary-color)' }} /> Ý kiến & Góp ý của Nhân sự
          </h3>
        </div>

        {filteredFeedbacks.length === 0 ? (
          <div style={{ padding: '60px', textAlign: 'center', color: 'var(--text-secondary)' }}>
            <SmileOutlined style={{ fontSize: 40, opacity: 0.3, marginBottom: 12 }} />
            <p>Chưa có góp ý nào phù hợp với bộ lọc.</p>
          </div>
        ) : (
          <List
            itemLayout="vertical"
            dataSource={filteredFeedbacks}
            pagination={{ pageSize: 5, showSizeChanger: false }}
            renderItem={(fb) => {
              const catConfig = CATEGORY_CONFIG[fb.category] || CATEGORY_CONFIG['Khác'];
              return (
                <List.Item
                  key={fb.id}
                  style={{
                    padding: '20px 24px',
                    borderBottom: '1px solid var(--border-color)',
                    animation: 'fadeInUp 0.3s ease-out'
                  }}
                >
                  {/* Header Row */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
                    <Space size="middle">
                      <Avatar style={{ backgroundColor: 'rgba(16,185,129,0.1)', color: 'var(--primary-color)', fontWeight: 700, fontSize: 16 }} size={42}>
                        {(fb.senderFullName || fb.senderName || '?').charAt(0)}
                      </Avatar>
                      <div>
                        <div style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: 14 }}>{fb.senderFullName || fb.senderName || 'Ẩn danh'}</div>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 2 }}>
                          <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{fb.senderRole || 'Nhân viên'}</span>
                          <span style={{ color: 'var(--border-color)' }}>•</span>
                          <Tag color={catConfig.color} icon={catConfig.icon} style={{ fontSize: 10, margin: 0 }}>
                            {fb.category}
                          </Tag>
                          {fb.mucLoai && (
                            <Tag style={{ fontSize: 10, margin: 0, color: '#14365c', borderColor: '#14365c', background: 'transparent' }}>
                              {tenMuc(loaiCua(fb))}
                            </Tag>
                          )}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
                          {new Date(fb.createdAt).toLocaleString('vi-VN')}
                        </div>
                      </div>
                    </Space>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Rate disabled defaultValue={fb.rating} style={{ fontSize: 14, color: '#fbbf24' }} />
                      <Tag color={fb.status === 'RESOLVED' ? 'success' : 'warning'}
                        icon={fb.status === 'RESOLVED' ? <CheckCircleOutlined /> : <ClockCircleOutlined />}
                      >
                        {fb.status === 'RESOLVED' ? 'Đã xử lý' : 'Chờ xử lý'}
                      </Tag>
                      <Button
                        size="small" type="text"
                        icon={<DeleteOutlined style={{ color: 'var(--danger-color)' }} />}
                        onClick={() => handleDelete(fb.id)}
                        title="Xóa góp ý"
                      />
                    </div>
                  </div>

                  {/* Message content */}
                  <div style={{
                    color: 'var(--text-primary)', fontSize: 13, marginLeft: 58,
                    backgroundColor: 'var(--bg-secondary)',
                    padding: '12px 16px', borderRadius: 10,
                    borderLeft: '3px solid var(--primary-color)',
                    marginBottom: 12, lineHeight: 1.6
                  }}>
                    "{fb.content || fb.message}"
                  </div>

                  {/* Bài được khiếu nại (gửi từ hộp chi tiết bài trong app) */}
                  {fb.mucLoai && !fb.mucId && (
                    // Khiếu nại cũ chỉ xếp vào mục: nói về nhiều bài cùng lúc, hoặc về
                    // ngày không có lượt chấm công nào nên không có bài để gắn
                    <div style={{ marginLeft: 58, fontSize: 12, color: 'var(--text-secondary)', marginBottom: 10 }}>
                      Thuộc mục {tenMuc(fb.mucLoai)}, không gắn bài cụ thể (khiếu nại nhiều bài một lúc, hoặc ngày không có lượt chấm công).
                    </div>
                  )}
                  {fb.mucLoai && fb.mucId && (
                    <div style={{ marginLeft: 58 }}>
                      {fb.muc ? <TheBaiKhieuNai muc={fb.muc} /> : (
                        <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 10 }}>
                          Bài được khiếu nại ({fb.mucLoai} #{fb.mucId}) không còn trên hệ thống.
                        </div>
                      )}
                    </div>
                  )}

                  {/* Ảnh đính kèm (link Cloudinary như các phần khác) — bấm để phóng to */}
                  {Array.isArray(fb.imageUrls) && fb.imageUrls.length > 0 && (
                    <div style={{ marginLeft: 58, marginBottom: 12 }}>
                      <Image.PreviewGroup>
                        <Space size={8} wrap>
                          {fb.imageUrls.map((url, i) => (
                            <Image
                              key={i}
                              src={anhThuNho(url)}
                              preview={{ src: anhXemLon(url) }}
                              width={72}
                              height={72}
                              style={{ objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border-color)' }}
                              alt={`Ảnh đính kèm ${i + 1}`}
                              fallback={ANH_LOI}
                            />
                          ))}
                        </Space>
                      </Image.PreviewGroup>
                    </div>
                  )}

                  {/* Admin reply or reply form */}
                  {fb.adminReply ? (
                    <div style={{
                      marginLeft: 58, padding: '10px 14px',
                      background: 'rgba(16, 185, 129, 0.06)',
                      borderRadius: 8, borderLeft: '3px solid var(--success-color)',
                      fontSize: 12
                    }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--primary-color)', marginBottom: 4, display: 'flex', alignItems: 'center' }}>
                        <CheckCircleOutlined style={{ marginRight: 4 }} />
                        Phản hồi từ {fb.resolvedByFullName || fb.resolvedBy || 'Admin'}:
                      </div>
                      <div style={{ color: 'var(--text-primary)' }}>{fb.adminReply}</div>
                      {Array.isArray(fb.replyImageUrls) && fb.replyImageUrls.length > 0 && (
                        <div style={{ marginTop: 8 }}>
                          <Image.PreviewGroup>
                            <Space size={8} wrap>
                              {fb.replyImageUrls.map((url, i) => (
                                <Image
                                  key={i}
                                  src={anhThuNho(url)}
                                  preview={{ src: anhXemLon(url) }}
                                  width={64}
                                  height={64}
                                  style={{ objectFit: 'cover', borderRadius: 6, border: '1px solid var(--border-color)' }}
                                  alt={`Ảnh trả lời ${i + 1}`}
                                  fallback={ANH_LOI}
                                />
                              ))}
                            </Space>
                          </Image.PreviewGroup>
                        </div>
                      )}
                      {fb.resolvedAt && (
                        <div style={{ fontSize: 10, color: 'var(--text-secondary)', marginTop: 4 }}>
                          {new Date(fb.resolvedAt).toLocaleString('vi-VN')}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div style={{ marginLeft: 58 }}>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {DOI_MUC[fb.muc?.loai] && (() => {
                        const cach = DOI_MUC[fb.muc.loai];
                        return (
                          <Select
                            size="small"
                            value={mucChon[fb.id] || cach.hienTai(fb.muc)}
                            onChange={v => setMucChon(prev => ({ ...prev, [fb.id]: v }))}
                            options={Object.entries(cach.ten).map(([value, ten]) => ({
                              value, label: cach.diem ? `${ten} · ${cach.diem[value]}đ` : ten
                            }))}
                            style={{ width: 170 }}
                            title={`${fb.muc.loai === 'THUC_CHIEN' ? 'Loại thực chiến' : 'Dạng bài'} — nhân sự chọn nhầm thì đổi ở đây, bấm nút bên cạnh để lưu cùng lúc duyệt lại`}
                          />
                        );
                      })()}
                      {fb.muc && DUYET_LAI[fb.muc.loai] && (() => {
                        const mucMoi = mucMoiCua(fb);
                        const nhan = nhanNut(fb.muc, mucMoi);
                        const chinh = canDuyetLai(fb.muc) || !!mucMoi;
                        return (
                          <Button
                            size="small"
                            type={chinh ? 'primary' : 'default'}
                            icon={<CheckCircleOutlined />}
                            loading={dangDuyet === fb.id}
                            onClick={() => duyetLai(fb)}
                            style={chinh ? { backgroundColor: '#14365c', borderColor: '#14365c' } : undefined}
                            title={chinh
                              ? `${nhan.replace(' & trả lời', '')} rồi gửi lời trả lời cho nhân sự. Ô bên cạnh trống thì gửi: "${traLoiMacDinh(fb.muc, mucMoi)}"`
                              : `Không cần duyệt gì thêm — chỉ đóng khiếu nại. Ô bên cạnh trống thì gửi: "${traLoiMacDinh(fb.muc)}"`}
                          >
                            {nhan}
                          </Button>
                        );
                      })()}
                      <Input
                        placeholder={fb.muc ? 'Lời trả lời (để trống thì gửi câu mặc định khi Duyệt lại)...' : 'Nhập phản hồi cho nhân sự (dán ảnh bằng Ctrl+V được)...'}
                        size="small"
                        value={replyInputs[fb.id] || ''}
                        onChange={e => setReplyInputs(prev => ({ ...prev, [fb.id]: e.target.value }))}
                        onPressEnter={() => handleReply(fb.id)}
                        onPaste={e => {
                          const anh = Array.from(e.clipboardData?.files || []).filter(laAnh);
                          if (anh.length) { e.preventDefault(); themAnh(fb.id, anh); }
                        }}
                        style={{ fontSize: '12px', flex: 1 }}
                      />
                      <input
                        id={`tl-anh-${fb.id}`}
                        type="file"
                        accept="image/*"
                        multiple
                        hidden
                        onChange={e => { themAnh(fb.id, e.target.files); e.target.value = ''; }}
                      />
                      <Button
                        size="small"
                        icon={<PaperClipOutlined />}
                        title={`Đính kèm ảnh (tối đa ${TOI_DA_ANH_TRA_LOI}) — nhân sự xem được trong app`}
                        disabled={anhCua(fb.id).length >= TOI_DA_ANH_TRA_LOI}
                        onClick={() => document.getElementById(`tl-anh-${fb.id}`)?.click()}
                      >
                        {anhCua(fb.id).length ? `${anhCua(fb.id).length}/${TOI_DA_ANH_TRA_LOI}` : 'Ảnh'}
                      </Button>
                      <Button
                        type="primary"
                        size="small"
                        icon={<SendOutlined />}
                        loading={dangGui === fb.id}
                        title="Gửi phản hồi"
                        style={{ backgroundColor: 'var(--primary-color)', borderColor: 'var(--primary-color)' }}
                        onClick={() => handleReply(fb.id)}
                      />
                    </div>
                    {anhCua(fb.id).length > 0 && (
                      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 10 }}>
                        {anhCua(fb.id).map((f, i) => (
                          <AnhDaChon key={`${f.name}-${f.lastModified}-${i}`} file={f} onBo={() => boAnh(fb.id, i)} />
                        ))}
                      </div>
                    )}
                    </div>
                  )}
                </List.Item>
              );
            }}
          />
        )}
      </div>
    </div>
  );
};
