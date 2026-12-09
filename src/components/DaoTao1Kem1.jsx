import React, { useContext, useMemo, useState } from 'react';
import { anhThuNho, anhXemLon } from '../utils/anhCloudinary';
import { Table, Button, Space, Avatar, Tag, Input, Select, Image, Popconfirm, Alert, message, DatePicker } from 'antd';
import dayjs from 'dayjs';
import { TeamOutlined, DownloadOutlined, CheckCircleOutlined, CloseCircleOutlined, ClockCircleOutlined, SearchOutlined, DeleteOutlined, CopyOutlined } from '@ant-design/icons';
import { AppContext } from '../context/AppContext';
import { apiClient } from '../utils/apiClient';
import { exportToCSV } from '../utils/exportCsv';
import { khopTen } from '../utils/locBang';
import { timNopTrung } from '../utils/nopTrung';
import { useHopLyDoTuChoi } from './ui/HopLyDoTuChoi';
import { useDuyetHangLoat } from './ui/DuyetHangLoat';

/*
 * DUYỆT BÁO CÁO ĐÀO TẠO 1-1
 *
 * Trước đây app nộp là máy chủ tự duyệt và cộng 5đ ngay; bảng này chỉ để xem,
 * cột trạng thái còn ghi cứng "Đã duyệt" bất kể dữ liệu. Giờ báo cáo vào CHỜ
 * DUYỆT, Admin duyệt thì mới cộng điểm — cùng một luồng với Thực chiến.
 *
 * Báo cáo tự duyệt đời cũ vẫn hiện "Đã duyệt"; bấm Từ chối là thu hồi 5đ đã
 * cộng, nên Admin rà lại được cả những báo cáo lọt qua trước đây.
 */

const TRANG_THAI = {
  PENDING:  { mau: 'warning', icon: <ClockCircleOutlined />, chu: 'Chờ duyệt' },
  APPROVED: { mau: 'success', icon: <CheckCircleOutlined />, chu: 'Đã duyệt' },
  REJECTED: { mau: 'error',   icon: <CloseCircleOutlined />, chu: 'Từ chối' },
};

export const DaoTao1Kem1 = () => {
  const { oneOnOneTrainings, users, refresh } = useContext(AppContext);
  // Mặc định mở ra là thấy việc cần làm; không còn đơn chờ thì tự nhiên trống
  const [locTrangThai, setLocTrangThai] = useState('PENDING');
  const [tuKhoa, setTuKhoa] = useState('');
  // Lọc theo tháng nộp (giờ máy người xem = giờ VN); để trống là mọi tháng
  const [thang, setThang] = useState(null);
  const [dangXuLy, setDangXuLy] = useState(null);   // id đang duyệt/từ chối
  const [hoiLyDo, hopLyDo] = useHopLyDoTuChoi();

  const nguoi = (id) => users.find(u => u.id === id);
  const soCho = oneOnOneTrainings.filter(o => o.status === 'PENDING').length;

  // Báo cáo máy chủ TỰ DUYỆT theo cách cũ: đã duyệt mà chưa ai duyệt tay.
  const tuDuyetCu = oneOnOneTrainings.filter(o => o.status === 'APPROVED' && !o.reviewedAt);
  const soNguoiTuDuyet = new Set(tuDuyetCu.map(o => o.userId)).size;
  const [dangChuyen, setDangChuyen] = useState(false);

  const chuyenVeChoDuyet = async () => {
    setDangChuyen(true);
    try {
      const kq = await apiClient.post('/training/1-on-1/reset-auto-approved', {});
      message.success(`Đã chuyển ${kq?.soBaoCao ?? 0} báo cáo của ${kq?.soNguoi ?? 0} nhân sự về chờ duyệt, hoàn lại ${kq?.tongDiemHoan ?? 0}đ.`, 6);
      if (kq?.khongTimThayNhatKy > 0) {
        message.warning(`${kq.khongTimThayNhatKy} báo cáo không tìm thấy dòng nhật ký điểm — đã hoàn 5đ theo quy định.`, 8);
      }
      setLocTrangThai('PENDING');
      await refresh('oneOnOne', 'kpi');
    } catch (e) {
      message.error(e?.message || 'Không chuyển được');
    } finally {
      setDangChuyen(false);
    }
  };

  const hienThi = useMemo(() => oneOnOneTrainings.filter(o =>
    (locTrangThai === 'ALL' || o.status === locTrangThai)
    && (!thang || (o.submittedAt && dayjs(o.submittedAt).isSame(thang, 'month')))
    && khopTen(tuKhoa, nguoi(o.userId)?.name || o.userName, o.content)
  ), [oneOnOneTrainings, locTrangThai, thang, tuKhoa, users]);

  /*
   * Báo cáo nộp trùng: cùng người, cùng nội dung, nộp cách nhau không quá 30
   * phút — thường do bấm Gửi hai lần hoặc mạng chậm tưởng chưa gửi. Gắn nhãn
   * cho cả nhóm để Admin thấy ngay trên cả hai trang, tự chọn giữ cái nào.
   */
  const idNopTrung = useMemo(() => timNopTrung(oneOnOneTrainings), [oneOnOneTrainings]);

  // Nộp trùng không cho duyệt hàng loạt — duyệt cả nhóm là cộng 5đ hai lần
  const hangLoat = useDuyetHangLoat({
    rows: hienThi,
    tenMuc: 'báo cáo đào tạo 1-1',
    duyetMot: (id) => apiClient.put(`/training/1-on-1/${id}/approve`, {}),
    xoaMot: (id) => apiClient.delete(`/training/1-on-1/${id}`),
    taiLai: () => refresh('oneOnOne', 'kpi'),
    lyDoKhongChon: (r) => (idNopTrung.has(r.id) ? 'Nộp trùng — xem và duyệt riêng' : null),
  });

  const xoa = async (o) => {
    setDangXuLy(o.id);
    try {
      const kq = await apiClient.delete(`/training/1-on-1/${o.id}`);
      message.success(kq?.thuHoi > 0
        ? `Đã xóa báo cáo và thu hồi ${kq.thuHoi}đ của ${nguoi(o.userId)?.name || o.userName}.`
        : 'Đã xóa báo cáo.');
      await refresh('oneOnOne', 'kpi');
    } catch (e) {
      message.error(e?.message || 'Không xóa được báo cáo');
    } finally {
      setDangXuLy(null);
    }
  };

  /** [lyDo]: khi từ chối — lỗi thì ném ra để hộp nhập lý do hiện ngay, không đóng hộp. */
  const xuLy = async (o, hanhDong, lyDo) => {
    setDangXuLy(o.id);
    try {
      await apiClient.put(`/training/1-on-1/${o.id}/${hanhDong}`, lyDo ? { reason: lyDo } : {});
      const ten = nguoi(o.userId)?.name || o.userName;
      message.success(hanhDong === 'approve'
        ? `Đã duyệt, cộng 5đ Thực chiến cho ${ten}.`
        : (o.status === 'APPROVED' ? `Đã từ chối và thu hồi 5đ của ${ten}.` : `Đã từ chối báo cáo của ${ten}.`));
      await refresh('oneOnOne', 'kpi');
    } catch (e) {
      if (lyDo) throw e;
      message.error(e?.message || 'Không xử lý được báo cáo');
    } finally {
      setDangXuLy(null);
    }
  };

  const cot = [
    {
      title: 'Nhân sự',
      key: 'user',
      render: (_, r) => {
        const u = nguoi(r.userId);
        return (
          <Space>
            <Avatar src={anhThuNho(u?.avatar || r.userAvatar)} />
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{u?.name || r.userName}</span>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{u?.phone}</span>
            </div>
          </Space>
        );
      },
    },
    { title: 'Nội dung đào tạo', dataIndex: 'content', key: 'content', render: (v) => <span style={{ whiteSpace: 'normal' }}>{v}</span> },
    {
      title: 'Hình ảnh',
      dataIndex: 'photoUrl',
      key: 'photoUrl',
      render: (url) => url ? <Image src={anhThuNho(url)} preview={{ src: anhXemLon(url) }} width={60} style={{ borderRadius: 6 }} /> : <span style={{ color: 'var(--text-secondary)' }}>Không có ảnh</span>,
    },
    {
      title: 'Nộp lúc',
      dataIndex: 'submittedAt',
      key: 'submittedAt',
      render: (t) => t ? new Date(t).toLocaleString('vi-VN') : '—',
    },
    {
      title: 'Trạng thái',
      key: 'status',
      render: (_, r) => {
        const tt = TRANG_THAI[r.status] || TRANG_THAI.PENDING;
        return (
          <Space size={4} wrap>
            <Tag color={tt.mau} icon={tt.icon}>{tt.chu}</Tag>
            {idNopTrung.has(r.id) && <Tag color="purple" icon={<CopyOutlined />}>Nộp trùng</Tag>}
            {r.status === 'REJECTED' && r.rejectReason && (
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', whiteSpace: 'normal', maxWidth: 220 }}>
                Lý do: {r.rejectReason}
              </div>
            )}
          </Space>
        );
      },
    },
    {
      title: 'Hành động',
      key: 'actions',
      fixed: 'right',
      width: 230,
      render: (_, r) => (
        <Space size={4}>
          {r.status !== 'APPROVED' && (
            <Button size="small" type="primary" icon={<CheckCircleOutlined />} loading={dangXuLy === r.id}
                    style={{ backgroundColor: 'var(--primary-color)', borderColor: 'var(--primary-color)' }}
                    onClick={() => xuLy(r, 'approve')}>
              Duyệt
            </Button>
          )}
          {r.status !== 'REJECTED' && (
            <Button size="small" danger icon={<CloseCircleOutlined />} loading={dangXuLy === r.id}
                    onClick={() => hoiLyDo({
                      tieuDe: 'Từ chối báo cáo đào tạo 1-1',
                      moTa: r.status === 'APPROVED'
                        ? 'Báo cáo đã được duyệt — từ chối sẽ thu hồi 5đ đã cộng.'
                        : 'Nhân sự sẽ nhận thông báo báo cáo không được duyệt.',
                      guiDi: (lyDo) => xuLy(r, 'reject', lyDo),
                    })}>
              Từ chối
            </Button>
          )}
          <Popconfirm
            title="Xóa hẳn báo cáo này?"
            description={r.status === 'APPROVED'
              ? <span>Báo cáo đã được duyệt — xóa sẽ <b>thu hồi điểm</b> đã cộng.<br />Không khôi phục được.</span>
              : 'Không khôi phục được. Nhân sự không nhận thông báo.'}
            okText="Xóa" cancelText="Hủy" okButtonProps={{ danger: true }}
            onConfirm={() => xoa(r)}
          >
            <Button size="small" type="text" danger icon={<DeleteOutlined />} loading={dangXuLy === r.id} title="Xóa báo cáo" />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const xuatBaoCao = () => {
    exportToCSV(hienThi.map(o => ({
      userName: nguoi(o.userId)?.name || o.userName,
      content: o.content,
      submittedAt: o.submittedAt ? new Date(o.submittedAt).toLocaleString('vi-VN') : '',
      status: (TRANG_THAI[o.status] || TRANG_THAI.PENDING).chu,
    })), [
      { title: 'Nhân sự', key: 'userName' },
      { title: 'Nội dung', key: 'content' },
      { title: 'Thời gian', key: 'submittedAt' },
      { title: 'Trạng thái', key: 'status' },
    ], thang ? `Bao_Cao_Dao_Tao_1_1_${thang.format('MM_YYYY')}.csv` : 'Bao_Cao_Dao_Tao_1_1.csv');
  };

  return (
    <div className="premium-card" style={{ padding: 0, overflow: 'hidden' }}>
      {hopLyDo}
      <div style={{ padding: '20px', borderBottom: '1px solid var(--border-color)', display: 'flex', flexWrap: 'wrap', gap: 16, justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-secondary)' }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <TeamOutlined style={{ fontSize: 20, color: '#ec4899' }} />
          <span style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>Báo cáo Đào tạo 1-1</span>
          {soCho > 0 && <Tag color="warning">{soCho} chờ duyệt</Tag>}
        </div>
        <Space wrap>
          <Input placeholder="Tìm theo tên, nội dung..." allowClear prefix={<SearchOutlined />} style={{ width: 240 }}
                 onChange={e => setTuKhoa(e.target.value)} />
          <DatePicker picker="month" value={thang} onChange={setThang} format="MM/YYYY"
                      placeholder="Tất cả các tháng" allowClear style={{ width: 150 }} />
          <Select value={locTrangThai} onChange={setLocTrangThai} style={{ width: 160 }} options={[
            { value: 'PENDING', label: 'Chờ duyệt' },
            { value: 'APPROVED', label: 'Đã duyệt' },
            { value: 'REJECTED', label: 'Từ chối' },
            { value: 'ALL', label: 'Tất cả trạng thái' },
          ]} />
          <Button type="primary" danger icon={<DownloadOutlined />} onClick={xuatBaoCao}>Xuất báo cáo</Button>
        </Space>
      </div>
      {tuDuyetCu.length > 0 && (
        <Alert
          type="warning"
          showIcon
          style={{ margin: '12px 16px 0' }}
          title={`${tuDuyetCu.length} báo cáo của ${soNguoiTuDuyet} nhân sự đã được hệ thống TỰ DUYỆT và cộng điểm theo cách cũ`}
          description="Chuyển về chờ duyệt để xét lại từng báo cáo. Điểm đã cộng được hoàn lại đúng số đã vào (ai đã đầy nhóm Thực chiến thì lần đó thực ra không được cộng, nên cũng không bị trừ). Báo cáo nào bạn duyệt lại sẽ được cộng lại."
          action={
            <Popconfirm
              title="Chuyển về chờ duyệt và hoàn điểm?"
              description={<span>{tuDuyetCu.length} báo cáo sẽ về trạng thái <b>Chờ duyệt</b>.<br />Nhân sự nhận thông báo bị trừ điểm kèm lý do.</span>}
              okText="Chuyển và hoàn điểm" cancelText="Hủy" okButtonProps={{ danger: true }}
              onConfirm={chuyenVeChoDuyet}
            >
              <Button danger loading={dangChuyen}>Chuyển về chờ duyệt</Button>
            </Popconfirm>
          }
        />
      )}
      {hangLoat.thanh}
      <Table
        columns={cot}
        dataSource={hienThi}
        rowKey="id"
        rowSelection={hangLoat.rowSelection}
        pagination={{ defaultPageSize: 10, showSizeChanger: true, pageSizeOptions: [10, 30, 50, 100] }}
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: locTrangThai === 'PENDING' && !thang && oneOnOneTrainings.length > 0
          ? <div style={{ padding: '24px 0', color: 'var(--text-secondary)' }}>
              Không có báo cáo nào chờ duyệt.
              <div style={{ marginTop: 8 }}><Button size="small" onClick={() => setLocTrangThai('ALL')}>Xem tất cả</Button></div>
            </div>
          : undefined }}
      />
    </div>
  );
};

export default DaoTao1Kem1;
