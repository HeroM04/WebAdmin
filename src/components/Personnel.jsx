import React, { useContext, useEffect, useState } from 'react';
import { anhThuNho, anhXemLon } from '../utils/anhCloudinary';
import { Table, Button, Space, Avatar, Tag, Modal, Form, Input, Select, Popconfirm, Card, Row, Col, Divider, message, Drawer, Descriptions, Progress, Upload, DatePicker, Tabs, Badge, Checkbox, Image } from 'antd';
import dayjs from 'dayjs';
import { AppContext } from '../context/AppContext';
import { rowClick } from '../utils/tableRow';
import { NhapNhanSu } from './NhapNhanSu';
import { PhienDangNhap } from './PhienDangNhap';
import { nenAnh } from '../utils/nenAnh';
import {
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  SafetyCertificateOutlined,
  KeyOutlined,
  LaptopOutlined,
  UserAddOutlined,
  EyeOutlined,
  MailOutlined,
  PhoneOutlined,
  TeamOutlined,
  TrophyOutlined,
  SearchOutlined,
  LoadingOutlined,
  GiftOutlined, FileExcelOutlined
} from '@ant-design/icons';
import { apiClient } from '../utils/apiClient';
import { ReferralSubmissions } from './ReferralSubmissions';
import { DaiSoLieu } from './ui/DaiSoLieu';

// Wait, the React Context import is correct. Let's make sure there is no react-redux import.
// Yes! I'll write the code correctly without react-redux.

const PersonnelList = () => {
  const { departments, users, addUser, updateUser, deleteUser, purgeUser } = useContext(AppContext);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ACTIVE');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [moNhapExcel, setMoNhapExcel] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [detailUser, setDetailUser] = useState(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState(null);
  const [xemAnh, setXemAnh] = useState(null); // ảnh hồ sơ đang phóng to
  const [form] = Form.useForm();

  // Open Modal for Add
  const showAddModal = () => {
    setEditingUser(null);
    setAvatarUrl(null);
    form.resetFields();
    setIsModalOpen(true);
  };

  // Open Modal for Edit
  const showEditModal = (record) => {
    setEditingUser(record);
    setAvatarUrl(record.avatar || record.avatarUrl || null);
    form.setFieldsValue({
      name: record.name,
      email: record.email,
      phone: record.phone,
      role: record.role,
      deptId: record.deptId,
      status: record.status,
      referrerId: record.referrerId ?? undefined,
      joinedDate: record.joinedDate ? dayjs(record.joinedDate) : undefined,
      allowCheckinUntil9: record.allowCheckinUntil9 === true
    });
    setIsModalOpen(true);
  };

  // Handle Form Submit
  const handleOk = () => {
    form
      .validateFields()
      .then(async values => {
        try {
          const payload = {
            ...values,
            avatarUrl,
            // 0 báo cho backend biết là gỡ bỏ, khác với "không sửa"
            referrerId: values.referrerId === undefined || values.referrerId === null
              ? (editingUser ? 0 : null)
              : values.referrerId,
            joinedDate: values.joinedDate ? values.joinedDate.format('YYYY-MM-DD') : null,
            allowCheckinUntil9: values.allowCheckinUntil9 === true
          };
          if (editingUser) {
            await updateUser({ ...editingUser, ...payload });
            message.success('Cập nhật thông tin nhân viên thành công!');
          } else {
            await addUser(payload);
            message.success('Thêm mới nhân viên thành công!');
          }
          setIsModalOpen(false);
        } catch (e) {
          message.error(e.message || 'Lỗi hệ thống');
        }
      })
      .catch(info => {
        console.log('Validate Failed:', info);
      });
  };

  const customUpload = async (options) => {
    const { file, onSuccess, onError } = options;
    try {
      setUploadingAvatar(true);
      // Ảnh điện thoại 5–15 MB vượt trần Cloudinary (10 MB) / máy chủ (15 MB).
      // Ảnh đại diện chỉ cần 800px, thu nhỏ ngay ở đây rồi mới gửi.
      const anhNho = await nenAnh(file, 800, 0.85);
      const res = await apiClient.upload('/upload/image', anhNho);
      if (res && res.url) {
        setAvatarUrl(res.url);
        onSuccess("Ok");
        message.success('Tải ảnh lên thành công');
      } else {
        throw new Error('Không nhận được URL ảnh từ server');
      }
    } catch (err) {
      console.error(err);
      onError({ err });
      // Nói đúng lý do máy chủ trả về thay vì "thất bại" chung chung
      message.error(err?.message || (typeof err === 'string' ? err : 'Tải ảnh lên thất bại'));
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleCancel = () => {
    setIsModalOpen(false);
  };

  const handlePurge = async (record) => {
    try {
      const daXoa = await purgeUser(record.id);
      const tom = daXoa && typeof daXoa === 'object'
        ? Object.entries(daXoa).filter(([b]) => b !== 'users').map(([b, n]) => n + ' ' + b).join(', ')
        : '';
      message.success('Đã xóa vĩnh viễn ' + record.name + (tom ? ' cùng ' + tom : '') + '.');
      setDrawerOpen(false);
    } catch (e) {
      message.error(e?.message || 'Không xóa được');
    }
  };

  const handleDelete = async (id) => {
    try {
      await deleteUser(id);
      message.success('Đã xóa nhân viên ra khỏi danh sách hệ thống!');
    } catch (e) {
      message.error(e.message || 'Lỗi hệ thống');
    }
  };

  const handleRunReferrals = async () => {
    try {
      const res = await apiClient.post('/users/referrals/run', {});
      const n = res?.granted ?? 0;
      if (n === 0) {
        message.info('Chưa có ai đủ điều kiện cộng điểm giới thiệu.');
      } else {
        message.success(`Đã cộng điểm giới thiệu cho ${n} người.`);
      }
    } catch (e) {
      message.error(e?.message || 'Lỗi khi soát điểm giới thiệu');
    }
  };

  // Đặt lại mật khẩu: Admin tự gõ mật khẩu mới rồi nhắn riêng cho nhân sự.
  // Trước đây gán cứng 123456 — ai cũng đoán được, và chính con số này từng
  // hiện công khai trên màn hình đăng nhập của app.
  const [resetPw, setResetPw] = useState(null);   // { id, name }
  const [resetPwValue, setResetPwValue] = useState('');
  // Xem tài khoản này đang được đăng nhập ở những máy nào, và cắt khi cần
  const [xemPhien, setXemPhien] = useState(null); // { id, name }
  const handleResetPassword = async () => {
    const pw = resetPwValue.trim();
    if (pw.length < 6) { message.warning('Mật khẩu mới phải từ 6 ký tự.'); return; }
    try {
      await apiClient.put(`/users/${resetPw.id}/reset-password`, { newPassword: pw });
      message.success(`Đã đặt lại mật khẩu cho ${resetPw.name}. Nhắn riêng cho nhân sự, không gửi vào nhóm.`);
      setResetPw(null); setResetPwValue('');
    } catch (e) {
      message.error(e.message || 'Lỗi hệ thống khi đặt lại mật khẩu');
    }
  };

  // Tổng toàn công ty, không theo bộ lọc — bộ lọc chỉ đổi số cạnh tiêu đề bảng.
  // users có cả người đã nghỉ (xóa mềm = INACTIVE), nên đếm theo trạng thái.
  const dangLam = users.filter(u => u.status === 'ACTIVE');
  const soSale = dangLam.filter(u => u.role === 'SALE').length;
  const soTruongPhong = dangLam.filter(u => u.role === 'TRUONG_PHONG').length;
  const soQuanTri = dangLam.filter(u => u.role === 'ADMIN').length;
  const soVanPhong = dangLam.length - soSale - soTruongPhong - soQuanTri;
  const soDaNghi = users.filter(u => u.status !== 'ACTIVE').length;

  const filteredUsers = [...users]
    .filter(u => {
      const matchName = !search || 
        String(u.name || '').toLowerCase().includes(search.toLowerCase()) || 
        String(u.id || '').toLowerCase().includes(search.toLowerCase()) || 
        String(u.phone || '').includes(search);
      const matchDept = deptFilter === 'ALL' || u.deptId === deptFilter;
      const matchStatus = statusFilter === 'ALL' || u.status === statusFilter;
      return matchName && matchDept && matchStatus;
    })
    .sort((a, b) => {
      const deptA = String(a.deptId || 'zzz');
      const deptB = String(b.deptId || 'zzz');
      if (deptA !== deptB) return deptA.localeCompare(deptB);
      return String(a.name || '').localeCompare(String(b.name || ''));
    });

  const getDeptName = (deptId) => {
    const dept = departments.find(d => d.id === deptId);
    return dept ? dept.name : 'Chưa phân phòng';
  };

  // Ngày tròn một tháng kể từ ngày vào làm — mốc người giới thiệu được +15đ
  const matureInfo = (record) => {
    const joined = record.joinedDate || (record.createdAt ? record.createdAt.substring(0, 10) : null);
    if (!joined) return null;
    const mature = dayjs(joined).add(1, 'month');
    return { joined, mature, done: !mature.isAfter(dayjs(), 'day') };
  };

  // User columns for Table
  const columns = [
    {
      title: 'Mã NV',
      dataIndex: 'id',
      key: 'id',
      render: (id) => <Tag color="geekblue" style={{ fontFamily: 'monospace', fontWeight: 600 }}>{id}</Tag>
    },
    {
      title: 'Nhân viên',
      key: 'name',
      render: (_, record) => (
        <Space>
          <span className={record.avatar ? 'no-row-click' : undefined} title={record.avatar ? 'Bấm để xem ảnh lớn' : undefined}
            onClick={record.avatar ? (e) => { e.stopPropagation(); setXemAnh(record.avatar); } : undefined}
            style={{ cursor: record.avatar ? 'zoom-in' : undefined, display: 'inline-flex' }}>
            <Avatar src={anhThuNho(record.avatar)} size="default" style={{ border: '2px solid var(--border-color)' }} />
          </span>
          <div>
            <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{record.name}</span>
            <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>{record.email}</div>
          </div>
        </Space>
      )
    },
    {
      title: 'Số điện thoại',
      dataIndex: 'phone',
      key: 'phone',
      render: (text) => <span style={{ color: 'var(--text-primary)' }}>{text}</span>
    },
    {
      title: 'Phòng ban',
      dataIndex: 'deptId',
      key: 'deptId',
      render: (deptId) => {
        const dept = departments.find(d => d.id === deptId);
        return <Tag color="blue">{dept ? dept.name : 'Chưa phân phòng'}</Tag>;
      }
    },
    {
      title: 'Người giới thiệu',
      key: 'referrer',
      width: 190,
      render: (_, record) => {
        if (!record.referrerId) {
          return <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Tự ứng tuyển</span>;
        }
        const info = matureInfo(record);
        return (
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary)' }}>
              {record.referrerFullName || `#${record.referrerId}`}
            </div>
            {info && (
              info.done
                ? <Tag color="success" style={{ fontSize: 10, marginTop: 2 }}>Đã đủ tháng · đã cộng điểm giới thiệu</Tag>
                : <Tag color="warning" style={{ fontSize: 10, marginTop: 2 }}>
                    Đủ tháng {info.mature.format('DD/MM')}
                  </Tag>
            )}
          </div>
        );
      }
    },
    {
      title: 'Vai trò',
      dataIndex: 'role',
      key: 'role',
      render: (role) => {
        const colors = {
          SALE: 'green',
          TRUONG_PHONG: 'orange',
          ADMIN: 'purple',
          VAN_PHONG: 'blue'
        };
        const color = colors[role] || 'default';

        return (
          <Tag color={color} style={{ fontWeight: 500 }}>
            {role}
          </Tag>
        );
      }
    },
    {
      title: 'Trạng thái',
      dataIndex: 'status',
      key: 'status',
      render: (status) => (
        <Tag color={status === 'ACTIVE' ? 'success' : 'error'} style={{ borderRadius: 4 }}>
          {status === 'ACTIVE' ? 'Hoạt động' : 'Tạm khóa'}
        </Tag>
      )
    },
    {
      title: 'Thao tác',
      key: 'actions',
      align: 'center',
      className: 'no-row-click',
      render: (_, record) => (
        <Space size="small">
          <Button type="text" icon={<EditOutlined style={{ color: 'var(--primary-color)' }} />} onClick={() => showEditModal(record)}>Sửa</Button>
          {record.status === 'INACTIVE' ? (
            /* Đã khóa rồi → bước hai: xóa hẳn. Dành cho tài khoản thử nghiệm;
               người thật nghỉ việc thì cứ để khóa, giữ lịch sử để tính lương. */
            <Popconfirm
              title="Xóa vĩnh viễn?"
              description={<span>Mất toàn bộ chấm công, điểm KPI, giao dịch, bài đăng, lương của <b>{record.name}</b>.<br />Không khôi phục được. Chỉ dùng cho tài khoản thử nghiệm.</span>}
              okText="Xóa vĩnh viễn"
              cancelText="Hủy"
              onConfirm={() => handlePurge(record)}
              okButtonProps={{ danger: true }}
            >
              <Button type="text" danger icon={<DeleteOutlined />}>Xóa vĩnh viễn</Button>
            </Popconfirm>
          ) : (
            <Popconfirm
              title="Khóa tài khoản"
              description="Nhân sự bị khóa, không đăng nhập được nữa. Lịch sử chấm công, KPI, lương vẫn giữ."
              okText="Khóa"
              cancelText="Hủy"
              onConfirm={() => handleDelete(record.id)}
              okButtonProps={{ danger: true }}
            >
              <Button type="text" icon={<DeleteOutlined style={{ color: 'var(--danger-color)' }} />} />
            </Popconfirm>
          )}
        </Space>
      )
    }
  ];

  const rolePermissions = [
    {
      role: 'SALE',
      desc: 'Nhân viên kinh doanh trực tiếp tiếp thị và chốt deal',
      permissions: ['Gửi chấm công ngoại tuyến', 'Báo cáo cuộc gặp khách', 'Đăng bài lan tỏa BĐS', 'Gửi Deal chốt căn']
    },
    {
      role: 'TRUONG_PHONG',
      desc: 'Quản lý phòng ban, hỗ trợ chốt deal',
      permissions: ['Xem Dashboard phòng ban', 'Duyệt chấm công & thực chiến', 'Phê duyệt deal của phòng ban']
    },
    {
      role: 'ADMIN',
      desc: 'Quản trị nhân sự toàn hệ thống',
      permissions: ['CRUD tài khoản nhân viên', 'Phê duyệt toàn bộ yêu cầu', 'Reset điểm KPI', 'Quản lý lớp đào tạo']
    },
    {
      role: 'VAN_PHONG',
      desc: 'Nhân viên hành chính văn phòng',
      permissions: ['Xem Dashboard công ty', 'Quản lý hành chính']
    }
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      
      {/* Overview stats & action row */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ color: 'var(--text-secondary)' }}>
          Quản lý danh sách nhân sự, phân bổ sơ đồ phòng ban và cấp quyền vận hành hệ thống.
        </div>
        <Space>
          <Popconfirm
            title="Soát điểm gieo hạt nhân sự mới?"
            description="Cộng điểm giới thiệu cho người giới thiệu khi nhân sự mới đã làm đủ một tháng. Hệ thống vẫn tự chạy lúc 23:20 mỗi ngày."
            okText="Soát ngay" cancelText="Hủy" onConfirm={handleRunReferrals}
          >
            <Button icon={<GiftOutlined />} style={{ borderRadius: 8, height: 40 }}>
              Soát điểm giới thiệu
            </Button>
          </Popconfirm>
          <Button icon={<FileExcelOutlined />} style={{ borderRadius: 8, height: 40 }} onClick={() => setMoNhapExcel(true)}>
            Nhập từ Excel
          </Button>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            style={{ backgroundColor: 'var(--primary-color)', borderColor: 'var(--primary-color)', borderRadius: 8, height: 40 }}
            onClick={showAddModal}
          >
            Thêm Nhân Viên
          </Button>
        </Space>
      </div>

      <div style={{ marginBottom: 16 }}>
        <DaiSoLieu items={[
          { nhan: 'Đang làm việc', giaTri: dangLam.length, ton: 'dat', phu: 'tất cả tài khoản đang hoạt động' },
          { nhan: 'Kinh doanh', giaTri: soSale + soTruongPhong, phu: `${soSale} sale · ${soTruongPhong} trưởng phòng` },
          { nhan: 'Văn phòng', giaTri: soVanPhong, phu: 'chỉ chấm công, không chấm KPI' },
          { nhan: 'Quản trị', giaTri: soQuanTri, phu: 'tài khoản Admin' },
          { nhan: 'Đã nghỉ / đã khóa', giaTri: soDaNghi, ton: 'trung', phu: 'giữ lại lịch sử' },
        ]} />
      </div>

      <Row gutter={[16, 16]}>
        {/* Top: Users table */}
        <Col xs={24} xl={24}>
          <div className="premium-card">
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-color)', display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <TeamOutlined style={{ color: 'var(--primary-color)', fontSize: 18 }} />
                <h3 style={{ margin: 0, color: 'var(--text-primary)' }}>Danh sách Nhân sự</h3>
                {/* Số người đang hiện theo bộ lọc (phòng ban, trạng thái, ô tìm) */}
                <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>· {filteredUsers.length} người</span>
              </div>
              <div style={{ display: 'flex', gap: 12 }}>
                <Input.Search placeholder="Tìm mã, tên nhân viên..." allowClear style={{ width: 200 }} onChange={e => setSearch(e.target.value)} />
                <Select value={deptFilter} onChange={setDeptFilter} style={{ width: 160 }} options={[{ value: 'ALL', label: 'Tất cả phòng ban' }, ...[...departments].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })).map(d => ({ value: d.id, label: d.name }))]} />
                <Select value={statusFilter} onChange={setStatusFilter} style={{ width: 140 }} options={[{ value: 'ALL', label: 'Tất cả trạng thái' }, { value: 'ACTIVE', label: 'Hoạt động' }, { value: 'INACTIVE', label: 'Đã khóa / đã nghỉ' }]} />
              </div>
            </div>
            <Table
              dataSource={filteredUsers}
              columns={columns}
              rowKey="id"
              size="small"
              onRow={rowClick((record) => { setDetailUser(record); setDrawerOpen(true); })}
              pagination={{ defaultPageSize: 15, showSizeChanger: true, pageSizeOptions: [10, 20, 50, 100], showTotal: (tong) => `Tổng ${tong} người` }}
              scroll={{ x: 'max-content' }}
            />
          </div>
        </Col>
      </Row>

      {/* Bottom: Permissions & Roles Matrix */}
      <div className="premium-card" style={{ marginTop: 16 }}>
        <h3 style={{ color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8, margin: 0, padding: '16px 20px' }}>
          <SafetyCertificateOutlined style={{ color: 'var(--primary-color)' }} /> Phân Quyền Hệ Thống
        </h3>
        <Divider style={{ margin: 0, borderColor: 'var(--border-color)' }} />
        
        <Row gutter={[16, 16]} style={{ padding: 20 }}>
          {rolePermissions.map((rp, i) => (
            <Col xs={24} sm={12} xl={6} key={i}>
              <Card 
                bodyStyle={{ padding: 16 }} 
                style={{ 
                  height: '100%',
                  backgroundColor: 'var(--bg-secondary)', 
                  borderColor: 'var(--border-color)',
                  borderRadius: 8
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <KeyOutlined style={{ color: rp.role === 'ADMIN' ? 'purple' : rp.role === 'TRUONG_PHONG' ? 'gold' : rp.role === 'SALE' ? 'green' : 'blue' }} />
                  <span style={{ fontWeight: 'bold', color: 'var(--text-primary)' }}>{rp.role}</span>
                </div>
                <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: 12 }}>{rp.desc}</p>
                
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {rp.permissions.map((p, j) => (
                    <Tag key={j} style={{ fontSize: '11px', borderRadius: 4, margin: 0, backgroundColor: 'rgba(255,255,255,0.05)', color: 'var(--text-primary)', borderColor: 'var(--border-color)' }}>
                      {p}
                    </Tag>
                  ))}
                </div>
              </Card>
            </Col>
          ))}
        </Row>
      </div>

      {/* Add/Edit Modal */}
      <NhapNhanSu open={moNhapExcel} onClose={() => setMoNhapExcel(false)} />

      <Modal
        title={editingUser ? 'Cập Nhật Thông Tin Nhân Viên' : 'Thêm Nhân Viên Mới'}
        open={isModalOpen}
        onOk={handleOk}
        onCancel={handleCancel}
        okText={editingUser ? 'Lưu Thay Đổi' : 'Thêm Mới'}
        cancelText="Hủy"
        okButtonProps={{ style: { backgroundColor: 'var(--primary-color)', borderColor: 'var(--primary-color)' } }}
      >
        <Form
          form={form}
          layout="vertical"
          name="userForm"
          style={{ marginTop: 16 }}
        >
          <Form.Item label="Ảnh Đại Diện" style={{ textAlign: 'center' }}>
            <Upload
              name="avatar"
              listType="picture-card"
              className="avatar-uploader"
              showUploadList={false}
              customRequest={customUpload}
              accept="image/*"
            >
              {uploadingAvatar ? (
                <div>
                  <LoadingOutlined />
                  <div style={{ marginTop: 8 }}>Đang tải...</div>
                </div>
              ) : avatarUrl ? (
                <img src={anhThuNho(avatarUrl)} alt="avatar" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '8px' }} />
              ) : (
                <div>
                  <PlusOutlined />
                  <div style={{ marginTop: 8 }}>Tải ảnh lên</div>
                </div>
              )}
            </Upload>
          </Form.Item>

          <Form.Item
            name="name"
            label="Họ và Tên"
            rules={[{ required: true, message: 'Vui lòng nhập họ và tên nhân viên!' }]}
          >
            <Input placeholder="Ví dụ: Nguyễn Văn A" />
          </Form.Item>



          <Form.Item
            name="phone"
            label="Số Điện Thoại"
            rules={[{ required: true, message: 'Vui lòng nhập số điện thoại!' }]}
          >
            <Input placeholder="Ví dụ: 0901234567" />
          </Form.Item>

          {!editingUser && (
            <Form.Item
              name="password"
              label="Mật khẩu ban đầu"
              rules={editingUser ? [] : [{ required: true, message: 'Nhập mật khẩu ban đầu' }, { min: 6, message: 'Ít nhất 6 ký tự' }]}
              tooltip="Nhắn riêng cho nhân sự và yêu cầu đổi ngay ngày đầu. Không dùng một mật khẩu chung cho nhiều người."
            >
              <Input.Password placeholder={editingUser ? 'Để trống nếu không đổi' : 'Ít nhất 6 ký tự'} />
            </Form.Item>
          )}

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item
                name="role"
                label="Vai Trò"
                rules={[{ required: true, message: 'Vui lòng chọn vai trò!' }]}
                initialValue="SALE"
              >
                <Select>
                  <Select.Option value="ADMIN">ADMIN</Select.Option>
                  <Select.Option value="TRUONG_PHONG">TRUONG_PHONG</Select.Option>
                  <Select.Option value="SALE">SALE</Select.Option>
                  <Select.Option value="VAN_PHONG">VAN_PHONG</Select.Option>
                </Select>
              </Form.Item>
            </Col>

            <Col span={12}>
              <Form.Item
                name="deptId"
                label="Phòng Ban"
                rules={[{ required: true, message: 'Vui lòng chọn phòng ban!' }]}
              >
                <Select placeholder="Chọn phòng">
                  {[...departments].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })).map(d => (
                    <Select.Option key={d.id} value={d.id}>
                      {d.name}
                    </Select.Option>
                  ))}
                </Select>
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col span={14}>
              <Form.Item
                name="referrerId"
                label="Người giới thiệu"
                tooltip="Gieo hạt nhân sự mới: người giới thiệu được cộng điểm Lan tỏa, nhưng chỉ khi nhân sự này làm đủ một tháng."
              >
                <Select
                  allowClear
                  showSearch
                  placeholder="Tự ứng tuyển (không có người giới thiệu)"
                  optionFilterProp="label"
                  options={users
                    .filter(u => u.status === 'ACTIVE' && (!editingUser || u.id !== editingUser.id))
                    .map(u => ({ value: u.id, label: `${u.name} — ${getDeptName(u.deptId)}` }))}
                />
              </Form.Item>
            </Col>

            <Col span={10}>
              <Form.Item
                name="joinedDate"
                label="Ngày vào làm"
                tooltip="Mốc để tính tròn một tháng cho điểm giới thiệu. Bỏ trống thì lấy ngày tạo tài khoản."
              >
                <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" placeholder="Chọn ngày" />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item
            name="allowCheckinUntil9"
            valuePropName="checked"
            label="Giờ chấm công"
            tooltip="Quy định chung là 08:45. Bật mục này cho những người được duyệt châm chước riêng (nhà xa, ca đặc thù) thì đến 09:00 mới tính đi muộn."
          >
            <Checkbox>Cho phép đến 09:00 mới tính đi muộn</Checkbox>
          </Form.Item>

          {editingUser && (
            <Form.Item
              name="status"
              label="Trạng thái tài khoản"
              rules={[{ required: true }]}
            >
              <Select>
                <Select.Option value="ACTIVE">Hoạt động (ACTIVE)</Select.Option>
                <Select.Option value="INACTIVE">Tạm khóa (INACTIVE)</Select.Option>
              </Select>
            </Form.Item>
          )}
        </Form>
      </Modal>

      {/* Personnel Detail Drawer */}
      <Modal
        title={resetPw ? `Đặt lại mật khẩu — ${resetPw.name}` : 'Đặt lại mật khẩu'}
        open={!!resetPw}
        onOk={handleResetPassword}
        onCancel={() => { setResetPw(null); setResetPwValue(''); }}
        okText="Đặt lại"
        cancelText="Hủy"
        destroyOnClose
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
          <Input.Password
            autoFocus
            placeholder="Mật khẩu mới, ít nhất 6 ký tự"
            value={resetPwValue}
            onChange={e => setResetPwValue(e.target.value)}
            onPressEnter={handleResetPassword}
          />
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            Nhắn mật khẩu này riêng cho nhân sự và yêu cầu đổi ngay sau khi đăng nhập.
          </div>
        </div>
      </Modal>

      <Drawer
        title={null}
        placement="right"
        width={480}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        styles={{ body: { padding: 0 } }}
      >
        {detailUser && (() => {
          const dept = departments.find(d => d.id === detailUser.deptId);
          const roleColors = { ADMIN: '#8b5cf6', TRUONG_PHONG: '#fbbf24', SALE: '#10b981', VAN_PHONG: '#3b82f6' };
          const roleColor = roleColors[detailUser.role] || '#94a3b8';
          return (
            <div>
              {/* Premium Header */}
              <div style={{ background: `linear-gradient(135deg, ${roleColor} 0%, ${roleColor}99 100%)`, padding: '32px 28px', position: 'relative', overflow: 'hidden' }}>
                <div style={{ position: 'absolute', bottom: -30, right: -30, width: 120, height: 120, borderRadius: '50%', background: 'rgba(255,255,255,0.1)' }} />
                <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                  <Avatar src={anhThuNho(detailUser.avatar)} size={72}
                    onClick={detailUser.avatar ? () => setXemAnh(detailUser.avatar) : undefined}
                    title={detailUser.avatar ? 'Bấm để xem ảnh lớn' : undefined}
                    style={{ border: '4px solid rgba(255,255,255,0.5)', flexShrink: 0, cursor: detailUser.avatar ? 'zoom-in' : undefined }} />
                  <div>
                    <div style={{ fontSize: 22, fontWeight: 800, color: '#fff', fontFamily: 'Inter, sans-serif' }}>{detailUser.name}</div>
                    <div style={{ color: 'rgba(255,255,255,0.85)', fontSize: 14, marginTop: 2 }}>{detailUser.role}</div>
                    <div style={{ marginTop: 8 }}>
                      <Tag color={detailUser.status === 'ACTIVE' ? 'success' : 'error'}>{detailUser.status === 'ACTIVE' ? '● Đang hoạt động' : '○ Tạm khóa'}</Tag>
                    </div>
                  </div>
                </div>
              </div>

              <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
                {/* Contact Info */}
                <div className="premium-card" style={{ padding: 16 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)', letterSpacing: 1, marginBottom: 12 }}>THÔNG TIN LIÊN HỆ</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>

                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <PhoneOutlined style={{ color: roleColor, fontSize: 16 }} />
                      <div>
                        <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Số điện thoại</div>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{detailUser.phone || '—'}</div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <TeamOutlined style={{ color: roleColor, fontSize: 16 }} />
                      <div>
                        <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Phòng ban</div>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{dept ? dept.name : 'Chưa phân phòng'}</div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Role & Permission */}
                <div className="premium-card" style={{ padding: 16 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)', letterSpacing: 1, marginBottom: 12 }}>VAI TRÒ & QUYỀN HẠN</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                    <div style={{ width: 40, height: 40, borderRadius: 10, background: `${roleColor}20`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <SafetyCertificateOutlined style={{ color: roleColor, fontSize: 20 }} />
                    </div>
                    <div>
                      <div style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: 16 }}>{detailUser.role}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        {detailUser.role === 'HR' ? 'Quản trị hệ thống toàn quyền' :
                          detailUser.role === 'Manager' ? 'Quản lý phòng ban' : 'Nhân viên kinh doanh'}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {(detailUser.role === 'HR' ?
                      ['CRUD tài khoản', 'Duyệt toàn bộ', 'Reset KPI', 'Quản lý đào tạo'] :
                      detailUser.role === 'Manager' ?
                        ['Xem Dashboard', 'Duyệt chấm công', 'Duyệt thực chiến', 'Duyệt deal phòng ban'] :
                        ['Gửi chấm công', 'Báo cáo thực chiến', 'Đăng bài BĐS', 'Gửi Deal']
                    ).map((perm, i) => (
                      <Tag key={i} color="blue" style={{ fontSize: 11, padding: '3px 8px' }}>
                        ✓ {perm}
                      </Tag>
                    ))}
                  </div>
                </div>

                {/* ID Card */}
                <div className="premium-card" style={{ padding: 16, background: 'var(--bg-secondary)' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)', letterSpacing: 1, marginBottom: 8 }}>ID HỆ THỐNG</div>
                  <code style={{ fontSize: 12, color: 'var(--primary-color)', background: 'rgba(16,185,129,0.1)', padding: '4px 8px', borderRadius: 4 }}>{detailUser.id}</code>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%' }}>
                  <Space style={{ width: '100%' }}>
                    <Button
                      type="primary"
                      icon={<EditOutlined />}
                      style={{ flex: 1, backgroundColor: roleColor, borderColor: roleColor }}
                      onClick={() => { setDrawerOpen(false); showEditModal(detailUser); }}
                    >
                      Chỉnh sửa
                    </Button>
                    <Popconfirm
                      title="Xóa nhân viên này?"
                      onConfirm={() => { handleDelete(detailUser.id); setDrawerOpen(false); }}
                      okText="Xóa" cancelText="Hủy" okButtonProps={{ danger: true }}
                    >
                      <Button danger icon={<DeleteOutlined />} style={{ flex: 1 }}>Xóa</Button>
                    </Popconfirm>
                  </Space>
                  <Button
                    icon={<KeyOutlined />}
                    block
                    onClick={() => {
                      setResetPwValue('');
                      setResetPw({ id: detailUser.id, name: detailUser.name });
                    }}
                  >
                    Đặt lại mật khẩu
                  </Button>
                  <Button
                    icon={<LaptopOutlined />}
                    block
                    onClick={() => setXemPhien({ id: detailUser.id, name: detailUser.name })}
                  >
                    Thiết bị đang đăng nhập
                  </Button>
                </div>
              </div>
            </div>
          );
        })()}
      </Drawer>

      <PhienDangNhap
        open={!!xemPhien}
        userId={xemPhien?.id}
        userName={xemPhien?.name}
        onClose={() => setXemPhien(null)}
      />

      {/* Xem ảnh hồ sơ cỡ lớn: bấm avatar ở bảng hoặc trong chi tiết nhân sự */}
      {xemAnh && (
        <Image
          style={{ display: 'none' }}
          src={anhThuNho(xemAnh)}
          preview={{ open: true, src: anhXemLon(xemAnh), onOpenChange: (mo) => { if (!mo) setXemAnh(null); } }}
        />
      )}
    </div>
  );
};

export const Personnel = () => {
  const { users } = useContext(AppContext);
  const [pendingCount, setPendingCount] = useState(0);

  // Đếm đơn chờ duyệt để gắn badge lên tab, tránh đơn nằm im không ai biết
  useEffect(() => {
    let alive = true;
    apiClient.get('/referral-submissions/pending')
      .then(d => { if (alive) setPendingCount(Array.isArray(d) ? d.length : 0); })
      .catch(() => {});
    return () => { alive = false; };
  }, [users]);

  return (
    <Tabs
      defaultActiveKey="list"
      items={[
        {
          key: 'list',
          label: <span><TeamOutlined /> Danh sách nhân sự</span>,
          children: <PersonnelList />
        },
        {
          key: 'referrals',
          label: (
            <Badge count={pendingCount} size="small" offset={[8, -2]}>
              <span><GiftOutlined /> Đơn giới thiệu</span>
            </Badge>
          ),
          children: <ReferralSubmissions />
        },
      ]}
    />
  );
};
