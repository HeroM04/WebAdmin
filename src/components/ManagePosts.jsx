import React, { useContext, useState } from 'react';
import { anhThuNho, anhXemLon } from '../utils/anhCloudinary';
import { Table, Button, Space, Avatar, Tag, Input, Select, Popconfirm, message, Row, Col, Drawer, Modal, Form, Progress, Divider, DatePicker } from 'antd';
import {
  SearchOutlined, CheckCircleOutlined, CloseCircleOutlined, DeleteOutlined,
  ClockCircleOutlined, ShareAltOutlined, ScanOutlined, PlusOutlined, EditOutlined,
  EyeOutlined, FileImageOutlined, LinkOutlined, RobotOutlined,
  VideoCameraOutlined, FileTextOutlined
} from '@ant-design/icons';
import { AppContext } from '../context/AppContext';
import { doiKhoang } from '../utils/locBang';
import dayjs from 'dayjs';
import { rowClick } from '../utils/tableRow';
import { scanPostContent } from '../utils/aiScanner';
import { DaiSoLieu } from './ui/DaiSoLieu';
import { useHopLyDoTuChoi, DongLyDoTuChoi } from './ui/HopLyDoTuChoi';
import { useDuyetHangLoat } from './ui/DuyetHangLoat';
import { apiClient } from '../utils/apiClient';

const { Search } = Input;

const StatusTag = ({ status }) => {
  if (status === 'APPROVED') return <Tag color="success" icon={<CheckCircleOutlined />}>Đã duyệt</Tag>;
  if (status === 'REJECTED') return <Tag color="error" icon={<CloseCircleOutlined />}>Đã từ chối</Tag>;
  return <Tag color="warning" icon={<ClockCircleOutlined />}>Chờ duyệt</Tag>;
};

// Mã nền tảng máy chủ lưu (app gửi lên): FACEBOOK / TIKTOK / ZALO; OTHER là
// bài từ app đời cũ không chọn nền tảng. Bản ghi cũ nhập tay có thể còn "Facebook".
const nenTangOf = (p) => {
  const s = String(p || '').toUpperCase().replace(/\s/g, '');
  return s === 'FB' ? 'FACEBOOK' : (['FACEBOOK', 'TIKTOK', 'ZALO'].includes(s) ? s : 'OTHER');
};
const TEN_NEN_TANG = { FACEBOOK: 'Facebook', TIKTOK: 'TikTok', ZALO: 'Zalo', OTHER: 'Khác' };
const PLATFORM_COLORS = { FACEBOOK: '#1877f2', ZALO: '#0068ff', TIKTOK: '#010101' };
const PLATFORM_TAG_COLORS = { FACEBOOK: 'blue', ZALO: 'cyan', TIKTOK: 'purple' };
const tenNenTang = (p) => TEN_NEN_TANG[nenTangOf(p)];
const LUA_CHON_NEN_TANG = [
  { value: 'FACEBOOK', label: 'Facebook' }, { value: 'TIKTOK', label: 'TikTok' },
  { value: 'ZALO', label: 'Zalo' }, { value: 'OTHER', label: 'Khác' },
];

// Cả hai loại đều thuộc nhóm "Lan tỏa giá trị" (5đ/lượt, trần 30đ/tuần),
// tách ra để Admin theo dõi ai làm video xây kênh, ai chỉ đăng bài.
const CONTENT_TYPES = { VIDEO: 'Video xây kênh', POST: 'Bài đăng / Story' };

const contentTypeOf = (record) => (record?.contentType === 'VIDEO' ? 'VIDEO' : 'POST');

const ContentTypeTag = ({ record }) => {
  const type = contentTypeOf(record);
  return type === 'VIDEO'
    ? <Tag color="magenta" icon={<VideoCameraOutlined />}>{CONTENT_TYPES.VIDEO}</Tag>
    : <Tag color="geekblue" icon={<FileTextOutlined />}>{CONTENT_TYPES.POST}</Tag>;
};

export const ManagePosts = () => {
  const { posts, users, departments, currentUser, approvePost, rejectPost, deletePost, updatePost, addPost, refresh } = useContext(AppContext);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [platformFilter, setPlatformFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [dateRange, setDateRange] = useState(null);
  // Lọc theo tháng nộp (giờ máy người xem = giờ VN); để trống là mọi tháng
  const [thang, setThang] = useState(null);
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [detailRecord, setDetailRecord] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [hoiLyDo, hopLyDo] = useHopLyDoTuChoi();
  const [previewImg, setPreviewImg] = useState(null);
  const [detailAI, setDetailAI] = useState(null);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [form] = Form.useForm();

  const getUserById = (id) => users.find(u => u.id === id);
  const getDeptName = (deptId) => {
    const dept = departments?.find(d => d.id === deptId);
    return dept ? dept.name : '';
  };

  const filtered = posts.filter(item => {
    const user = getUserById(item.userId);
    const matchName = !search || (user?.name || '').toLowerCase().includes(search.toLowerCase())
      || (item.caption || '').toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'ALL' || item.status === statusFilter;
    const matchPlatform = platformFilter === 'ALL' || nenTangOf(item.platform) === platformFilter;
    const matchType = typeFilter === 'ALL' || contentTypeOf(item) === typeFilter;
    const matchDept = deptFilter === 'ALL' || (user && user.deptId === deptFilter);
    let matchDate = true;
    if (dateRange && dateRange[0] && dateRange[1] && item.submittedAt) {
      const itemDateStr = item.submittedAt.substring(0, 10);
      matchDate = itemDateStr >= dateRange[0] && itemDateStr <= dateRange[1];
    }
    if (thang && !(item.submittedAt && dayjs(item.submittedAt).isSame(thang, 'month'))) matchDate = false;
    return matchName && matchStatus && matchPlatform && matchType && matchDept && matchDate;
  });

  const approvedPosts = posts.filter(p => p.status === 'APPROVED');
  const stats = {
    total: posts.length,
    pending: posts.filter(p => p.status === 'PENDING').length,
    video: approvedPosts.filter(p => contentTypeOf(p) === 'VIDEO').length,
    post: approvedPosts.filter(p => contentTypeOf(p) === 'POST').length,
    rejected: posts.filter(p => p.status === 'REJECTED').length,
  };

  const openDetail = async (record) => {
    setDetailRecord(record);
    setDrawerOpen(true);
    setDetailAI(null);
    setIsAiLoading(true);
    try {
      const result = await scanPostContent(record.caption, record.screenshotUrl);
      setDetailAI(result);
    } catch (e) {
      console.error(e);
      setDetailAI({ score: 0, suggestion: 'REVIEW', reason: 'Lỗi gọi AI.' });
    } finally {
      setIsAiLoading(false);
    }
  };

  const openAdd = () => {
    setEditingRecord(null);
    form.resetFields();
    form.setFieldsValue({ userId: users.find(u => u.role === 'Nhân viên')?.id || users[0]?.id, platform: 'FACEBOOK', contentType: 'POST', status: 'PENDING' });
    setModalOpen(true);
  };

  const openEdit = (record) => {
    setEditingRecord(record);
    form.setFieldsValue({ userId: record.userId, platform: nenTangOf(record.platform), contentType: contentTypeOf(record), link: record.link, caption: record.caption, status: record.status, rejectReason: record.rejectReason || '' });
    setModalOpen(true);
  };

  const handleSave = () => {
    form.validateFields().then(async values => {
      try {
        if (editingRecord) {
          await updatePost({ ...editingRecord, ...values });
        } else {
          await addPost(values);
        }
        message.success(editingRecord ? 'Đã cập nhật bài đăng!' : 'Đã thêm bài đăng mới!');
        setModalOpen(false);
      } catch (e) {
        message.error(e.message || 'Lỗi hệ thống');
      }
    });
  };

  const handleDelete = async (id) => {
    try {
      await deletePost(id);
      message.success('Đã xóa.');
    } catch (e) {
      message.error(e.message || 'Lỗi hệ thống');
    }
  };

  const hangLoat = useDuyetHangLoat({
    rows: filtered,
    tenMuc: 'bài đăng',
    duyetMot: (id) => apiClient.put(`/social-posts/${id}/approve`, {}),
    xoaMot: (id) => apiClient.delete(`/social-posts/${id}`),
    taiLai: () => refresh('posts', 'kpi'),
  });

  const handleApprove = async (id) => {
    try {
      await approvePost(id, currentUser.name);
      message.success('Đã duyệt.');
      setDrawerOpen(false);
    } catch (e) {
      message.error(e.message || 'Lỗi hệ thống');
    }
  };

  const handleReject = (id) => hoiLyDo({
    tieuDe: 'Từ chối bài đăng',
    moTa: 'Bài đã duyệt thì 5đ Lan tỏa đã cộng sẽ được thu lại.',
    guiDi: async (lyDo) => {
      await rejectPost(id, lyDo);
      message.warning('Đã từ chối.');
      setDrawerOpen(false);
    },
  });

  const columns = [
    {
      title: 'Nhân sự',
      key: 'user',
      width: 150,
      render: (_, record) => {
        const user = getUserById(record.userId);
        return (
          <Space>
            <Avatar src={anhThuNho(user?.avatar)} size="small" />
            <div>
              <div style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: 13 }}>{user?.name || 'Ẩn danh'}</div>
              <Tag color={PLATFORM_TAG_COLORS[nenTangOf(record.platform)] || 'default'} style={{ fontSize: 10, marginTop: 2 }}>{tenNenTang(record.platform)}</Tag>
            </div>
          </Space>
        );
      }
    },
    {
      title: 'Phân loại',
      key: 'contentType',
      width: 140,
      filters: [
        { text: CONTENT_TYPES.VIDEO, value: 'VIDEO' },
        { text: CONTENT_TYPES.POST, value: 'POST' },
      ],
      onFilter: (value, record) => contentTypeOf(record) === value,
      render: (_, record) => <ContentTypeTag record={record} />
    },
    {
      title: 'Nội dung bài đăng',
      key: 'caption',
      width: 300,
      render: (_, record) => (
        <div>
          {/* Chỉ một dòng, dài quá thì cắt bằng dấu ba chấm — bấm vào dòng để
              mở ô chi tiết là thấy đầy đủ nội dung. */}
          <div
            title={record.caption}
            style={{ fontSize: 13, color: record.caption ? 'var(--text-primary)' : 'var(--text-secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 300 }}
          >
            {record.caption || 'Không có caption'}
          </div>
          {/* Story, video xây kênh có thể chỉ gửi ảnh chụp, không có link */}
          {record.link ? (
            <a href={record.link} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, color: 'var(--primary-color)' }}>
              <LinkOutlined style={{ marginRight: 4 }} />Xem bài gốc
            </a>
          ) : (
            <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Không có link · xem ảnh chụp</span>
          )}
        </div>
      )
    },
    {
      title: 'Ảnh chụp',
      key: 'screenshotUrl',
      width: 80,
      render: (_, record) => (
        record.screenshotUrl ? (
          <img src={anhThuNho(record.screenshotUrl)} alt="screenshot" style={{ width: 40, height: 40, borderRadius: 6, objectFit: 'cover', border: '1px solid var(--border-color)', cursor: 'zoom-in' }} title="Ảnh chụp màn hình (click xem)" onClick={() => setPreviewImg(record.screenshotUrl)} onError={(e) => { e.target.onerror = null; e.target.src = 'https://placehold.co/100x100?text=L%E1%BB%97i+%E1%BA%A3nh'; }} />
        ) : <span style={{fontSize: 10, color: 'var(--text-secondary)'}}>Không có</span>
      )
    },
    {
      title: 'AI Scan',
      key: 'ai',
      width: 150,
      render: (_, record) => {
        return (
          <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
            <RobotOutlined style={{ marginRight: 4 }} />
            Mở chi tiết để quét
          </div>
        );
      }
    },
    {
      title: 'Trạng thái',
      key: 'status',
      width: 130,
      render: (_, record) => (
        <div>
          <StatusTag status={record.status} />
          {record.approvedBy && <div style={{ fontSize: 10, color: 'var(--text-secondary)', marginTop: 3 }}>bởi {record.approvedBy}</div>}
        </div>
      )
    },
    {
      title: 'Hành động',
      key: 'actions',
      width: 180,
      fixed: 'right',
      className: 'no-row-click',
      render: (_, record) => (
        <Space size={4}>
          <Button size="small" type="text" icon={<EditOutlined style={{ color: 'var(--primary-color)' }} />} onClick={() => openEdit(record)}>Sửa</Button>
          {record.status === 'PENDING' && (
            <>
              <Button size="small" danger ghost icon={<CloseCircleOutlined />} onClick={() => handleReject(record.id)} />
              <Button size="small" type="primary" icon={<CheckCircleOutlined />} style={{ backgroundColor: 'var(--primary-color)', borderColor: 'var(--primary-color)' }} onClick={() => handleApprove(record.id)} />
            </>
          )}
          <Popconfirm title="Xóa bài đăng này?" onConfirm={() => handleDelete(record.id)} okText="Xóa" cancelText="Hủy" okButtonProps={{ danger: true }}>
            <Button size="small" type="text" icon={<DeleteOutlined style={{ color: 'var(--danger-color)' }} />} />
          </Popconfirm>
        </Space>
      )
    }
  ];

  const detailUser = detailRecord ? getUserById(detailRecord.userId) : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {hopLyDo}
      <DaiSoLieu items={[
        { nhan: 'Tổng nội dung', giaTri: stats.total },
        { nhan: 'Chờ duyệt', giaTri: stats.pending, ton: 'cho' },
        { nhan: 'Video xây kênh', giaTri: stats.video, phu: 'đã duyệt' },
        { nhan: 'Bài đăng', giaTri: stats.post, phu: 'đã duyệt' },
      ]} />

      <div className="premium-card" style={{ padding: '16px 20px' }}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Search placeholder="Tìm theo nhân sự hoặc nội dung..." allowClear style={{ width: 220 }} onChange={e => setSearch(e.target.value)} prefix={<SearchOutlined style={{ color: 'var(--text-secondary)' }} />} />
            <Select value={deptFilter} onChange={setDeptFilter} style={{ width: 150 }} options={[{ value: 'ALL', label: 'Tất cả phòng ban' }, ...(departments || []).map(d => ({ value: d.id, label: d.name }))]} />
            <Select value={platformFilter} onChange={setPlatformFilter} style={{ width: 130 }} options={[{ value: 'ALL', label: 'Tất cả nền tảng' }, ...LUA_CHON_NEN_TANG]} />
            <Select value={typeFilter} onChange={setTypeFilter} style={{ width: 160 }} options={[{ value: 'ALL', label: 'Tất cả phân loại' }, { value: 'VIDEO', label: CONTENT_TYPES.VIDEO }, { value: 'POST', label: CONTENT_TYPES.POST }]} />
            <Select value={statusFilter} onChange={setStatusFilter} style={{ width: 130 }} options={[{ value: 'ALL', label: 'Trạng thái' }, { value: 'PENDING', label: 'Chờ duyệt' }, { value: 'APPROVED', label: 'Đã duyệt' }, { value: 'REJECTED', label: 'Từ chối' }]} />
            <DatePicker picker="month" value={thang} onChange={setThang} format="MM/YYYY" placeholder="Tất cả các tháng" allowClear style={{ width: 150 }} />
            <DatePicker.RangePicker placeholder={['Từ ngày', 'Đến ngày']} format="DD/MM/YYYY" onChange={(dates) => setDateRange(doiKhoang(dates))} style={{ width: 240 }} />
          </div>
          <Button type="primary" icon={<PlusOutlined />} style={{ backgroundColor: 'var(--primary-color)', borderColor: 'var(--primary-color)' }} onClick={openAdd}>Thêm Bài đăng</Button>
        </div>
      </div>

      <div className="premium-card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <FileImageOutlined style={{ color: 'var(--primary-color)', fontSize: 16 }} />
          <h3 style={{ margin: 0, color: 'var(--text-primary)' }}>Danh sách Bài đăng Lan tỏa BĐS</h3>
          <Tag color="blue" style={{ marginLeft: 8, fontSize: 11 }}><ScanOutlined /> AI Scanner</Tag>
        </div>
        {hangLoat.thanh}
        <Table dataSource={filtered} columns={columns} rowKey="id" size="small" rowSelection={hangLoat.rowSelection} onRow={rowClick(openDetail)} pagination={{ defaultPageSize: 15, showSizeChanger: true, pageSizeOptions: [10, 20, 50, 100] }} scroll={{ x: 800 }} style={{ padding: '8px' }} />
      </div>

      {/* Detail Drawer */}
      <Drawer title={null} placement="right" width={520} open={drawerOpen} onClose={() => setDrawerOpen(false)} styles={{ body: { padding: 0 } }}>
        {detailRecord && detailUser && (
          <div>
            {/* Header with platform color */}
            <div style={{ background: `linear-gradient(135deg, ${PLATFORM_COLORS[nenTangOf(detailRecord.platform)] || '#3b82f6'} 0%, #8b5cf6 100%)`, padding: '28px', position: 'relative', overflow: 'hidden' }}>
              <div style={{ position: 'absolute', top: -20, right: -20, width: 100, height: 100, borderRadius: '50%', background: 'rgba(255,255,255,0.1)' }} />
              <Space size={14} align="start">
                <Avatar src={anhThuNho(detailUser.avatar)} size={56} style={{ border: '3px solid rgba(255,255,255,0.5)' }} />
                <div>
                  <div style={{ fontSize: 18, fontWeight: 800, color: '#fff', fontFamily: 'Inter, sans-serif' }}>{detailUser.name}</div>
                  <div style={{ color: 'rgba(255,255,255,0.8)', fontSize: 13 }}>Chia sẻ trên <strong>{tenNenTang(detailRecord.platform)}</strong></div>
                  <div style={{ color: 'rgba(255,255,255,0.7)', fontSize: 11 }}>{new Date(detailRecord.submittedAt).toLocaleString('vi-VN')}</div>
                  <div style={{ marginTop: 8 }}>
                    <Space size={4}>
                      <StatusTag status={detailRecord.status} />
                      <ContentTypeTag record={detailRecord} />
                    </Space>
                  </div>
                </div>
              </Space>
            </div>

            <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Post content */}
              <div className="premium-card" style={{ padding: 16 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)', letterSpacing: 1, marginBottom: 10 }}>NỘI DUNG BÀI ĐĂNG</div>
                <div style={{ fontSize: 13, color: detailRecord.caption ? 'var(--text-primary)' : 'var(--text-secondary)', lineHeight: 1.7, padding: '12px 14px', background: 'var(--bg-secondary)', borderRadius: 8, borderLeft: `3px solid ${PLATFORM_COLORS[nenTangOf(detailRecord.platform)] || '#3b82f6'}` }}>
                  {detailRecord.caption || 'Nhân sự không gửi caption — đối chiếu trên ảnh chụp màn hình.'}
                </div>
                <div style={{ marginTop: 10 }}>
                  {detailRecord.link ? (
                    <a href={detailRecord.link} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--primary-color)', fontSize: 12 }}>
                      <LinkOutlined style={{ marginRight: 6 }} />Xem bài viết gốc trên {tenNenTang(detailRecord.platform)}
                    </a>
                  ) : (
                    <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Không có link bài viết (story / video chỉ gửi ảnh chụp).</span>
                  )}
                </div>
              </div>

              {detailRecord.screenshotUrl && (
                <div className="premium-card" style={{ padding: 16 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)', letterSpacing: 1, marginBottom: 10 }}>ẢNH CHỤP MÀN HÌNH</div>
                  <img src={anhXemLon(detailRecord.screenshotUrl)} alt="screenshot" style={{ width: '100%', borderRadius: 8, cursor: 'zoom-in', border: '1px solid var(--border-color)' }} onClick={() => setPreviewImg(detailRecord.screenshotUrl)} onError={(e) => { e.target.onerror = null; e.target.src = 'https://placehold.co/400x300?text=L%E1%BB%97i+%E1%BA%A3nh'; }} />
                </div>
              )}

              {/* AI Result */}
              {isAiLoading ? (
                <div className="premium-card" style={{ padding: 24, textAlign: 'center' }}>
                  <div style={{ color: 'var(--primary-color)', marginBottom: 8 }}><RobotOutlined style={{ fontSize: 24 }} spin /></div>
                  <div style={{ fontSize: 13, color: 'var(--text-primary)', fontWeight: 600 }}>Gemini AI đang phân tích bài đăng...</div>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 6 }}>(Quá trình đọc chữ và hình ảnh thực tế có thể mất 5-10 giây)</div>
                </div>
              ) : detailAI && (
                <div className="premium-card" style={{ padding: 16, background: detailAI.suggestion === 'RECOMMEND' ? 'rgba(16,185,129,0.06)' : 'rgba(239,68,68,0.06)', borderColor: detailAI.suggestion === 'RECOMMEND' ? 'rgba(16,185,129,0.2)' : 'rgba(239,68,68,0.2)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                    <RobotOutlined style={{ color: detailAI.suggestion === 'RECOMMEND' ? 'var(--success-color)' : 'var(--danger-color)', fontSize: 18 }} />
                    <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>Kết quả Gemini AI (Thực tế)</div>
                  </div>
                  <Tag color={detailAI.suggestion === 'RECOMMEND' ? 'success' : 'error'} icon={detailAI.suggestion === 'RECOMMEND' ? <CheckCircleOutlined /> : <CloseCircleOutlined />} style={{ fontSize: 13, padding: '4px 12px', fontWeight: 700, marginBottom: 10, display: 'inline-flex' }}>
                    {detailAI.suggestion === 'RECOMMEND' ? '✅ KHUYÊN DUYỆT' : '❌ CẦN XEM XÉT'}
                  </Tag>
                  <div style={{ marginBottom: 6 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-secondary)', marginBottom: 4 }}>
                      <span>Điểm đánh giá truyền thông BĐS:</span><strong style={{ color: 'var(--text-primary)' }}>{detailAI.score}/100</strong>
                    </div>
                    <Progress percent={detailAI.score} strokeColor={detailAI.suggestion === 'RECOMMEND' ? '#10b981' : '#f87171'} railColor="var(--border-color)" size="small" showInfo={false} />
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', fontStyle: 'italic', background: 'rgba(255,255,255,0.5)', padding: 8, borderRadius: 6, marginTop: 8 }}>{detailAI.reason}</div>
                </div>
              )}

              {detailRecord.approvedBy && (
                <div className="premium-card" style={{ padding: 14, background: 'rgba(16,185,129,0.06)', borderColor: 'rgba(16,185,129,0.2)' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--success-color)', marginBottom: 6 }}>DUYỆT BỞI</div>
                  <strong style={{ color: 'var(--text-primary)' }}>{detailRecord.approvedBy}</strong>
                  {detailRecord.approvedAt && <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{new Date(detailRecord.approvedAt).toLocaleString('vi-VN')}</div>}
                </div>
              )}

              {detailRecord.status === 'REJECTED' && <DongLyDoTuChoi lyDo={detailRecord.rejectReason} />}

              {detailRecord.status === 'PENDING' && (
                <Space style={{ width: '100%' }}>
                  <Button danger ghost icon={<CloseCircleOutlined />} style={{ flex: 1 }} onClick={() => handleReject(detailRecord.id)}>Từ chối</Button>
                  <Button type="primary" icon={<CheckCircleOutlined />} style={{ flex: 1, backgroundColor: 'var(--primary-color)', borderColor: 'var(--primary-color)' }} onClick={() => handleApprove(detailRecord.id)}>Phê duyệt</Button>
                </Space>
              )}
              <Button icon={<EditOutlined />} block onClick={() => { setDrawerOpen(false); openEdit(detailRecord); }}>Chỉnh sửa</Button>
            </div>
          </div>
        )}
      </Drawer>

      {/* Add/Edit Modal */}
      <Modal title={editingRecord ? 'Chỉnh sửa Bài đăng' : 'Thêm Bài đăng Mới'} open={modalOpen} onOk={handleSave} onCancel={() => setModalOpen(false)} okText={editingRecord ? 'Lưu' : 'Thêm'} cancelText="Hủy" okButtonProps={{ style: { backgroundColor: 'var(--primary-color)', borderColor: 'var(--primary-color)' } }} width={540}>
        <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
          <Form.Item name="userId" label="Nhân sự" rules={[{ required: true }]}>
            <Select options={users.map(u => ({ value: u.id, label: `${u.name} (${u.role})` }))} />
          </Form.Item>
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="platform" label="Nền tảng" rules={[{ required: true }]}>
                <Select options={LUA_CHON_NEN_TANG} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="contentType" label="Phân loại lan tỏa" rules={[{ required: true }]}
                         tooltip="Cả hai đều được 5đ/lượt trong nhóm Lan tỏa (trần 30đ/tuần), tách ra để dễ theo dõi.">
                <Select options={[{ value: 'POST', label: CONTENT_TYPES.POST }, { value: 'VIDEO', label: CONTENT_TYPES.VIDEO }]} />
              </Form.Item>
            </Col>
          </Row>
          {editingRecord && (
            <Form.Item name="status" label="Trạng thái">
              <Select options={[{ value: 'PENDING', label: 'Chờ duyệt' }, { value: 'APPROVED', label: 'Đã duyệt' }, { value: 'REJECTED', label: 'Đã từ chối' }]} />
            </Form.Item>
          )}
          {editingRecord && (
            <Form.Item noStyle dependencies={['status']}>
              {({ getFieldValue }) => getFieldValue('status') === 'REJECTED' && (
                <Form.Item name="rejectReason" label="Lý do từ chối (nhân sự thấy trên app)"
                           rules={[{ required: true, whitespace: true, message: 'Nhập lý do để nhân sự biết vì sao bị từ chối.' }]}>
                  <Input.TextArea rows={2} maxLength={500} showCount />
                </Form.Item>
              )}
            </Form.Item>
          )}
          <Form.Item name="link" label="Link bài viết (không bắt buộc)">
            <Input placeholder="https://facebook.com/..." prefix={<LinkOutlined />} />
          </Form.Item>
          <Form.Item name="caption" label="Nội dung caption (không bắt buộc)">
            <Input.TextArea rows={5} placeholder="Nhập nội dung bài đăng về BĐS..." showCount maxLength={1000} />
          </Form.Item>
        </Form>
      </Modal>

      {/* Image Preview Modal */}
      <Modal open={!!previewImg} footer={null} onCancel={() => setPreviewImg(null)} centered>
        <img src={anhXemLon(previewImg)} alt="preview" style={{ width: '100%' }} />
      </Modal>
    </div>
  );
};
