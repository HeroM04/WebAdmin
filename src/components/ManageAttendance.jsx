import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { anhThuNho, anhXemLon } from '../utils/anhCloudinary';
import { Table, Button, Space, Avatar, Tag, Input, Select, Popconfirm, message, Row, Col, Drawer, Modal, Form, Divider, Badge, Upload, DatePicker, TimePicker, Tabs, Alert } from 'antd';
import dayjs from 'dayjs';
import {
  SearchOutlined, CheckCircleOutlined, CloseCircleOutlined, DeleteOutlined,
  ClockCircleOutlined, EnvironmentOutlined, FilterOutlined, PlusOutlined,
  EditOutlined, EyeOutlined, ClockCircleFilled, CameraOutlined, UserOutlined, DownloadOutlined,
  CalendarOutlined, TableOutlined
} from '@ant-design/icons';
import { AppContext } from '../context/AppContext';
import { khopTen } from '../utils/locBang';
import { docKhoangCach, laXa, NGUONG_XA_MET } from '../utils/khoangCach';
import { gopNgayCong, luotChoDuyet } from '../utils/ngayCong';
import { apiClient, fetchCoToken } from '../utils/apiClient';
import { exportToCSV } from '../utils/exportCsv';
import { rowClick } from '../utils/tableRow';
import { LeaveRequests } from './LeaveRequests';
import { BangCongThang } from './BangCongThang';
import { DaiSoLieu } from './ui/DaiSoLieu';
import { useHopLyDoTuChoi } from './ui/HopLyDoTuChoi';
import { useDuyetHangLoat } from './ui/DuyetHangLoat';
import { useHopChiTinhCong } from './ui/HopChiTinhCong';
import { coTheChiTinhCong, duongChiTinhCong, nhanChiTinhCong } from '../utils/chiTinhCong';
import { nhanGuiCham, goiYGuiCham } from '../utils/guiCham';

/** Nhãn "Gửi chậm X phút" cho lượt app gửi chậm do mạng — giờ trên bảng là giờ bấm. */
const NhanGuiCham = ({ luot }) => {
  const nhan = nhanGuiCham(luot);
  return nhan ? (
    <Tag color="gold" style={{ marginTop: 3, marginInlineEnd: 0 }} title={goiYGuiCham}>{nhan}</Tag>
  ) : null;
};

const { Search } = Input;

/** Khoảng cách tới văn phòng, dưới địa chỉ; xa bất thường thì tô cam dù đã duyệt. */
const KhoangCach = ({ met }) => {
  const chu = docKhoangCach(met);
  if (!chu) return null;
  const xa = laXa(met);
  return (
    <div
      style={{ fontSize: 11, marginTop: 2, fontWeight: xa ? 600 : 400, color: xa ? 'var(--warning-color)' : 'var(--text-secondary)' }}
      title={xa ? `Chấm công cách văn phòng hơn ${NGUONG_XA_MET} m` : undefined}
    >
      Cách văn phòng {chu}
    </div>
  );
};

const StatusTag = ({ status }) => {
  if (status === 'APPROVED') return <Tag color="success" icon={<CheckCircleOutlined />}>Đã duyệt</Tag>;
  if (status === 'REJECTED') return <Tag color="error" icon={<CloseCircleOutlined />}>Đã từ chối</Tag>;
  return <Tag color="warning" icon={<ClockCircleOutlined />}>Chờ duyệt</Tag>;
};

const AttendanceLogs = () => {
  const { users, departments, currentUser, approveAttendance, rejectAttendance, deleteAttendance, updateAttendance, refresh,
    attendance: dsChoDuyet } = useContext(AppContext);
  const [search, setSearch] = useState('');
  // Mặc định 'Chờ duyệt': mở trang là thấy đúng việc phải làm. Toàn bộ chấm công
  // thường ngày xem ở tab Bảng công tháng, không lật danh sách.
  const [statusFilter, setStatusFilter] = useState('PENDING');
  // Luôn xem MỘT tháng (mặc định tháng này): không chọn khoảng ngày thì máy chủ
  // phải đếm và thống kê trên toàn bộ lịch sử chấm công — càng ngày càng chậm.
  const [thang, setThang] = useState(() => dayjs().startOf('month'));
  const tuNgay = thang.startOf('month').format('YYYY-MM-DD');
  const denNgay = thang.endOf('month').format('YYYY-MM-DD');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [previewImg, setPreviewImg] = useState(null);
  const [detailRecord, setDetailRecord] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [hoiLyDo, hopLyDo] = useHopLyDoTuChoi();
  const [hoiChiTinhCong, hopChiTinhCong] = useHopChiTinhCong();
  const [form] = Form.useForm();

  // ── Dữ liệu lấy theo trang từ máy chủ ───────────────────────────────────
  //
  // Bảng chấm công là bảng lớn nhất hệ thống. Trước đây trang này đọc mảng
  // `attendance` mà AppContext kéo về sẵn, nhưng từ khi máy chủ phân trang thì
  // mảng đó chỉ còn một phần nhỏ — bảng hiện thiếu dữ liệu mà không báo gì.
  // Nay trang tự gọi máy chủ với đúng bộ lọc và đúng trang đang xem.
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [trang, setTrang] = useState(1);      // antd đếm trang từ 1
  const [coSo, setCoSo] = useState(15);
  const [tongNgayCong, setTongNgayCong] = useState(0);
  const [stats, setStats] = useState({ total: 0, pending: 0, approved: 0, rejected: 0 });

  const getUserById = (id) => users.find(u => u.id === id);
  const getDeptName = (deptId) => {
    const dept = departments.find(d => d.id === deptId);
    return dept ? dept.name : 'Chưa phân phòng';
  };

  // Gõ tìm kiếm liên tục thì chờ người dùng ngừng gõ rồi mới gọi máy chủ
  const [timTre, setTimTre] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setTimTre(search), 350);
    return () => clearTimeout(t);
  }, [search]);

  // Đổi bộ lọc thì phải quay về trang 1, không thì đang ở trang 12 mà lọc còn
  // 3 trang sẽ hiện bảng rỗng.
  useEffect(() => { setTrang(1); }, [timTre, statusFilter, deptFilter, tuNgay]);

  const taiDuLieu = useCallback(async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams({ page: String(trang - 1), size: String(coSo), from: tuNgay, to: denNgay });
      if (timTre) q.set('search', timTre);
      if (statusFilter !== 'ALL') q.set('status', statusFilter);
      if (deptFilter !== 'ALL') q.set('departmentId', String(deptFilter));
      const res = await apiClient.getRaw(`/attendance?${q.toString()}`);
      const data = Array.isArray(res?.data) ? res.data : [];
      setRows(data);
      setTongNgayCong(res?.page?.totalElements ?? 0);
      if (res?.stats) setStats(res.stats);
      return data;
    } catch (e) {
      message.error(e?.message || 'Không tải được danh sách chấm công');
      setRows([]);
      return null;
    } finally {
      setLoading(false);
    }
  }, [trang, coSo, timTre, statusFilter, deptFilter, tuNgay, denNgay]);

  // Lượt chờ duyệt nằm ở tháng khác tháng đang xem (danh sách chờ duyệt toàn
  // hệ thống đã có sẵn cho huy hiệu đỏ) — báo để Admin chuyển tháng, khỏi sót.
  const choThangKhac = useMemo(() => {
    const dem = {};
    for (const l of dsChoDuyet || []) {
      if (l?.status !== 'PENDING' || !l.checkinTime) continue;
      const t = dayjs(l.checkinTime).format('YYYY-MM');
      if (t !== thang.format('YYYY-MM')) dem[t] = (dem[t] || 0) + 1;
    }
    return Object.entries(dem).sort(([a], [b]) => b.localeCompare(a));
  }, [dsChoDuyet, thang]);

  useEffect(() => { taiDuLieu(); }, [taiDuLieu]);

  // Mỗi dòng = một ngày công, giữ ĐỦ mọi lượt vào/ra (xem utils/ngayCong.js)
  const filtered = gopNgayCong(rows);

  // `stats` do máy chủ đếm trên toàn bộ dữ liệu, không phải đếm mảng đang cầm.
  // Đếm tay chỉ ra đúng khi trình duyệt giữ cả bảng — điều không còn đúng nữa.

  const openDetail = (record) => {
    setDetailRecord(record);
    setDrawerOpen(true);
  };

  // Người được thêm chấm công tay: đang làm việc, không tính tài khoản quản trị
  const nguoiChamCong = users.filter((u) => u.status === 'ACTIVE' && u.role !== 'ADMIN');
  const [dangLuu, setDangLuu] = useState(false);

  /*
   * Cảnh báo (không chặn) khi ngày đang chọn đã có lượt chấm công: chọn nhầm ngày
   * là thêm trùng vào hôm đó. Ví dụ 18/12: định thêm cho tháng 11 mà để nguyên ngày
   * hôm nay, ra một lượt vào 08:35 chồng lên lượt app 08:39.
   */
  const nguoiThem = Form.useWatch('userId', form);
  const ngayThem = Form.useWatch('ngay', form);
  const [luotCoSan, setLuotCoSan] = useState([]);
  const khoaXem = modalOpen && !editingRecord && nguoiThem && ngayThem
    ? `${nguoiThem}|${ngayThem.format('YYYY-MM-DD')}` : null;
  useEffect(() => {
    if (!khoaXem) return undefined;
    let huy = false;
    const [ai, d] = khoaXem.split('|');
    apiClient.getRaw(`/attendance?userId=${ai}&from=${d}&to=${d}&size=50`)
      .then((res) => {
        if (huy) return;
        const ds = Array.isArray(res?.data) ? res.data : [];
        setLuotCoSan(ds.filter((l) => String(l.userId) === ai && l.status !== 'REJECTED' && l.checkinTime)
          .sort((a, b) => dayjs(a.checkinTime).valueOf() - dayjs(b.checkinTime).valueOf())
          .map((l) => ({ ...l, khoa: khoaXem })));
      })
      .catch(() => { if (!huy) setLuotCoSan([]); });
    return () => { huy = true; };
  }, [khoaXem]);
  // Chỉ hiện kết quả của đúng người + ngày đang chọn (đổi lựa chọn thì danh sách cũ tự ẩn)
  const luotTrungNgay = khoaXem ? luotCoSan.filter((l) => l.khoa === khoaXem) : [];
  const coVaoCoSan = luotTrungNgay.some((l) => l.actionType !== 'CHECK_OUT');

  /*
   * Thêm chấm công tay: Admin chọn người, NGÀY, GIỜ VÀO và / hoặc GIỜ RA.
   * Trước đây form này gửi lên /attendance/checkin — tức chấm công cho chính
   * tài khoản Admin, đúng giờ bấm nút, kèm tọa độ và ảnh mẫu, lỗi thì vẫn báo
   * "đã thêm". Nay gọi /attendance/them-tay: máy chủ tạo lượt vào / ra đúng
   * ngày giờ, duyệt luôn, tính điểm như duyệt chấm công, và gỡ vắng không phép
   * nếu đêm hôm đó đã bị chốt.
   */
  const openAdd = () => {
    setEditingRecord(null);
    form.resetFields();
    form.setFieldsValue({ ngay: dayjs() });
    setModalOpen(true);
  };

  /*
   * Sửa một ngày công: giờ vào, giờ ra (từng lượt), trạng thái. Sửa giờ đi qua
   * PUT /attendance/{id}/gio — máy chủ tính lại điểm đúng giờ / đi muộn và tăng
   * ca theo giờ mới, ghi giờ cũ + lý do vào ghi chú. Ví dụ tới 08:45 nhưng app
   * chậm, 08:46 mới nhận nên bị trừ đi muộn: sửa về 08:45 là được hoàn điểm.
   */
  const [luotSua, setLuotSua] = useState({ vao: null, ra: null });
  const gioCua = (luot) => (luot?.checkinTime ? dayjs(luot.checkinTime) : null);
  const openEdit = (ngay) => {
    const record = ngay.checkinRecord || ngay.checkoutRecord;
    setEditingRecord(record);
    setLuotSua({ vao: ngay.checkinRecord || null, ra: ngay.checkoutRecord || null });
    form.setFieldsValue({
      userId: record.userId, status: record.status, lyDoSuaGio: '', rejectReason: record.rejectReason || '',
      gioVao: gioCua(ngay.checkinRecord), gioRa: gioCua(ngay.checkoutRecord),
    });
    setModalOpen(true);
  };
  /** Những lượt có giờ mới khác giờ đang lưu: [[lượt, 'HH:mm'], …] */
  const luotDoiGio = (values) => [[luotSua.vao, values.gioVao], [luotSua.ra, values.gioRa]]
    .filter(([luot, g]) => luot && g && g.format('HH:mm') !== gioCua(luot).format('HH:mm'))
    .map(([luot, g]) => [luot, g.format('HH:mm')]);

  const handleSave = () => {
    form.validateFields().then(async values => {
      setDangLuu(true);
      try {
        if (editingRecord) {
          // Sửa giờ trước rồi mới đổi trạng thái: duyệt sau khi sửa thì điểm tính theo giờ mới
          const ketQua = [];
          for (const [luot, gio] of luotDoiGio(values)) {
            const kq = await apiClient.put(
              `/attendance/${luot.id}/gio?gio=${gio}&lyDo=${encodeURIComponent(values.lyDoSuaGio.trim())}`);
            if (kq?.moTa) ketQua.push(kq.moTa);
          }
          if (values.status !== editingRecord.status) {
            await updateAttendance({ ...editingRecord, status: values.status, rejectReason: values.rejectReason });
            ketQua.push('Đã cập nhật trạng thái.');
          } else if (ketQua.length) {
            await refresh('attendance', 'kpi');
          }
          message.success(ketQua.length ? ketQua.join(' ') : 'Không có gì thay đổi.', ketQua.length ? 6 : 3);
        } else {
          await apiClient.post('/attendance/them-tay', {
            userId: values.userId,
            ngay: values.ngay.format('YYYY-MM-DD'),
            gioVao: values.gioVao ? values.gioVao.format('HH:mm') : null,
            gioRa: values.gioRa ? values.gioRa.format('HH:mm') : null,
            ghiChu: values.ghiChu,
          });
          const ten = users.find((u) => u.id === values.userId)?.name || '';
          message.success(`Đã thêm chấm công cho ${ten} ngày ${values.ngay.format('DD/MM/YYYY')}.`);
        }
        setModalOpen(false);
        await taiDuLieu();
      } catch (e) {
        message.error(e?.message || 'Lỗi hệ thống');
      } finally {
        setDangLuu(false);
      }
    }).catch(() => {});
  };

  const handleExportCSV = () => {
    const exportData = filtered.map(r => {
      const user = getUserById(r.userId);
      const cIn = r.checkinRecord;
      const cOut = r.checkoutRecord;
      return {
        name: user?.name || 'Ẩn danh',
        dept: getDeptName(user?.deptId),
        checkInTime: cIn ? new Date(cIn.checkinTime).toLocaleString('vi-VN') : '',
        checkInLocation: cIn?.gpsLocation || cIn?.address || '',
        checkOutTime: cOut ? new Date(cOut.checkinTime).toLocaleString('vi-VN') : '',
        checkOutLocation: cOut?.gpsLocation || cOut?.address || '',
        status: (cIn && cIn.status === 'APPROVED') ? 'Hợp lệ' : ((cIn && cIn.status === 'REJECTED') ? 'Từ chối' : 'Chờ duyệt')
      };
    });
    exportToCSV(exportData, [
      { title: 'Nhân sự', key: 'name' },
      { title: 'Phòng ban', key: 'dept' },
      { title: 'Thời gian Check-in', key: 'checkInTime' },
      { title: 'Vị trí Check-in', key: 'checkInLocation' },
      { title: 'Thời gian Check-out', key: 'checkOutTime' },
      { title: 'Vị trí Check-out', key: 'checkOutLocation' },
      { title: 'Trạng thái', key: 'status' }
    ], 'Bao_Cao_Cham_Cong.csv');
  };

  const handleExportExcel = async () => {
    try {
      const baseUrl =(import.meta.env.VITE_API_BASE_URL || 'https://api.trilongland.vn/api/v1').replace('/api/v1', '/api');
      
      // Xuất đúng tháng đang xem (trước luôn là tháng hiện tại)
      const currentYear = thang.year();
      const currentMonth = thang.month() + 1;

      message.loading({ content: 'Đang tạo báo cáo Excel...', key: 'export_excel' });

      const response = await fetchCoToken(`${baseUrl}/reports/attendance?year=${currentYear}&month=${currentMonth}`);

      if (!response.ok) {
        throw new Error('Không thể tải báo cáo từ máy chủ');
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `BaoCaoChamCong_${currentMonth}_${currentYear}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      
      message.success({ content: 'Tải xuống thành công!', key: 'export_excel' });
    } catch (e) {
      message.error({ content: e.message || 'Lỗi khi xuất Excel', key: 'export_excel' });
    }
  };

  // Thao tác trên dòng áp cho MỌI lượt của ngày công, kể cả lượt không hiện
  // trên dòng — không thì lượt đó kẹt mãi ở "Chờ duyệt".
  const handleDelete = async (record) => {
    try {
      for (const r of record.records || []) await deleteAttendance(r.id);
      message.success('Đã xóa.');
      await taiDuLieu();
    } catch (e) {
      message.error(e.message || 'Lỗi hệ thống');
    }
  };

  const handleApprove = async (record) => {
    try {
      for (const r of luotChoDuyet(record)) {
        await approveAttendance(r.id, currentUser.name);
      }
      message.success('Đã duyệt.');
      setDrawerOpen(false);
      await taiDuLieu();
    } catch (e) {
      message.error(e.message || 'Lỗi hệ thống');
    }
  };

  /** Từ chối mọi lượt đang chờ của ngày — cùng một lý do (nhân sự xem trong Lịch sử trên app). */
  const handleReject = (record) => {
    const cho = (record.records || []).filter((x) => x.status === 'PENDING');
    hoiLyDo({
      tieuDe: cho.length > 1 ? `Từ chối cả ${cho.length} lượt chấm công chờ duyệt` : 'Từ chối chấm công',
      guiDi: async (lyDo) => {
        for (const r of cho) await rejectAttendance(r.id, lyDo);
        message.warning('Đã từ chối.');
        setDrawerOpen(false);
        await taiDuLieu();
      },
    });
  };

  /**
   * Duyệt một lượt mọi chấm công đang chờ khớp bộ lọc phòng ban / tên / khoảng
   * ngày — máy chủ duyệt cả những trang chưa mở, từ cũ tới mới, điểm tính như
   * bấm duyệt từng lượt.
   */
  const [dangDuyetTatCa, setDangDuyetTatCa] = useState(false);
  const duyetTatCa = async () => {
    setDangDuyetTatCa(true);
    try {
      const q = new URLSearchParams();
      if (timTre) q.set('search', timTre);
      if (deptFilter !== 'ALL') q.set('departmentId', String(deptFilter));
      q.set('from', tuNgay);
      q.set('to', denNgay);
      const kq = await apiClient.post(`/attendance/duyet-tat-ca?${q.toString()}`);
      const so = kq?.soLuot ?? 0;
      message.success(so ? `Đã duyệt ${so} lượt chấm công.` : 'Không có lượt nào đang chờ duyệt.');
      await Promise.all([taiDuLieu(), refresh('attendance', 'kpi')]);
    } catch (e) {
      message.error(e?.message || 'Duyệt tất cả không thành công');
    } finally {
      setDangDuyetTatCa(false);
    }
  };

  /*
   * Tick chọn nhiều ngày công rồi duyệt một lần (như Bài đăng / Thực chiến / 1-1).
   * Duyệt một ngày = duyệt lần lượt mọi lượt đang chờ của ngày đó, đúng API như
   * bấm duyệt tay; không bao giờ duyệt chen hai ngày của cùng một người. Bảng chia
   * trang ở máy chủ nên chỉ chọn được trong trang đang xem — mọi trang thì dùng
   * "Duyệt tất cả".
   */
  const hangLoat = useDuyetHangLoat({
    rows: filtered,
    tenMuc: 'ngày công',
    phamVi: 'ở trang này',
    duyetMot: async (id) => {
      const ngay = filtered.find((d) => d.id === id);
      for (const r of luotChoDuyet(ngay)) {
        await apiClient.put(`/attendance/${r.id}/status?status=APPROVED`);
      }
    },
    xoaMot: async (id) => {
      const ngay = filtered.find((d) => d.id === id);
      for (const r of ngay?.records || []) {
        await apiClient.delete(`/attendance/${r.id}`);
      }
    },
    taiLai: () => Promise.all([taiDuLieu(), refresh('attendance', 'kpi')]),
  });

  /** Duyệt / từ chối riêng một lượt (trong khung chi tiết). */
  const xuLyMotLuot = async (luot, duyet) => {
    const capNhatKhung = async () => {
      const moi = await taiDuLieu();
      // Giữ khung chi tiết mở, cập nhật theo dữ liệu mới
      const ngay = Array.isArray(moi) ? gopNgayCong(moi).find((d) => d.id === detailRecord?.id) : null;
      if (ngay) setDetailRecord(ngay); else setDrawerOpen(false);
    };
    if (!duyet) {
      hoiLyDo({
        tieuDe: 'Từ chối lượt chấm công này',
        guiDi: async (lyDo) => {
          await rejectAttendance(luot.id, lyDo);
          message.warning('Đã từ chối lượt này.');
          await capNhatKhung();
        },
      });
      return;
    }
    try {
      await approveAttendance(luot.id, currentUser.name);
      message.success('Đã duyệt lượt này.');
      await capNhatKhung();
    } catch (e) {
      message.error(e.message || 'Lỗi hệ thống');
    }
  };

  /**
   * "Chỉ tính công" một lượt vào (cheDo null = bỏ): giữ ngày công, không cho
   * điểm đúng giờ — người làm KPI chấm ở cửa lúc 08:45, lên tới nơi đã muộn.
   * Lượt đang chờ duyệt thì máy chủ duyệt luôn theo mức đã chọn.
   */
  const datChiTinhCong = async (luot, cheDo, lyDo) => {
    const kq = await apiClient.put(duongChiTinhCong(luot.id, cheDo, lyDo));
    message.success(kq?.moTa || 'Đã lưu.', 5);
    const moi = await taiDuLieu();
    const ngay = Array.isArray(moi) ? gopNgayCong(moi).find((d) => d.id === detailRecord?.id) : null;
    if (ngay) setDetailRecord(ngay); else setDrawerOpen(false);
    refresh('attendance', 'kpi');
  };
  const moChiTinhCong = (luot) => hoiChiTinhCong({
    tieuDe: luot.status === 'PENDING' ? 'Duyệt chỉ tính công' : 'Chỉ tính công lượt vào này',
    duyet: luot.status === 'PENDING',
    cheDoCu: luot.chiTinhCong,
    lyDoCu: luot.chiTinhCongLyDo,
    guiDi: (cheDo, lyDo) => datChiTinhCong(luot, cheDo, lyDo),
  });
  const boChiTinhCong = async (luot) => {
    try {
      await datChiTinhCong(luot, null);
    } catch (e) {
      message.error(e?.message || 'Lỗi hệ thống');
    }
  };

  const columns = [
    {
      title: 'Nhân sự',
      key: 'user',
      render: (_, record) => {
        const user = getUserById(record.userId);
        return (
          <Space>
            <Avatar src={anhThuNho(user?.avatar)} size="default" />
            <div>
              <div style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: 13 }}>{user?.name || 'Ẩn danh'}</div>
              <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{getDeptName(user?.deptId)}</div>
            </div>
          </Space>
        );
      }
    },
    {
      title: 'Thời gian Check-in',
      key: 'checkinTime',
      render: (_, record) => {
        const cIn = record.checkinRecord;
        return cIn ? (
          <div>
            <div style={{ color: 'var(--success-color)', fontSize: 13, fontWeight: 600 }}>
              {new Date(cIn.checkinTime).toLocaleString('vi-VN')}
            </div>
            {nhanChiTinhCong(cIn) && (
              <Tag color="orange" style={{ marginTop: 3, marginInlineEnd: 0 }} title={cIn.chiTinhCongLyDo || undefined}>
                {nhanChiTinhCong(cIn)}
              </Tag>
            )}
            <NhanGuiCham luot={cIn} />
            <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
              <EnvironmentOutlined style={{ color: '#ef4444', marginRight: 4 }} />{cIn.gpsLocation || cIn.address || 'Không xác định'}
            </div>
            <KhoangCach met={cIn.distanceToOffice} />
          </div>
        ) : <span style={{ color: '#cbd5e1' }}>—</span>;
      }
    },
    {
      title: 'Thời gian Check-out',
      key: 'checkoutTime',
      render: (_, record) => {
        const cOut = record.checkoutRecord;
        return cOut ? (
          <div>
            <div style={{ color: 'var(--info-color)', fontSize: 13, fontWeight: 600 }}>
              {new Date(cOut.checkinTime).toLocaleString('vi-VN')}
            </div>
            <NhanGuiCham luot={cOut} />
            <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
              <EnvironmentOutlined style={{ color: '#ef4444', marginRight: 4 }} />{cOut.gpsLocation || cOut.address || 'Không xác định'}
            </div>
            <KhoangCach met={cOut.distanceToOffice} />
          </div>
        ) : <span style={{ color: '#cbd5e1' }}>—</span>;
      }
    },
    {
      title: 'Ảnh Check-in',
      key: 'photo',
      width: 100,
      render: (_, record) => {
        const user = getUserById(record.userId);
        const cIn = record.checkinRecord;
        return (
          <Space size={4}>
            <img src={anhThuNho(user?.avatar)} alt="profile" style={{ width: 36, height: 36, borderRadius: 6, objectFit: 'cover', border: '2px solid var(--border-color)', cursor: 'pointer' }} title="Ảnh hồ sơ" onClick={() => setPreviewImg(user?.avatar)} onError={(e) => { e.target.onerror = null; e.target.src = 'https://placehold.co/100x100?text=No+Avatar'; }} />
            {cIn && cIn.photoUrl ? (
              <img src={anhThuNho(cIn.photoUrl)} alt="checkin" style={{ width: 36, height: 36, borderRadius: 6, objectFit: 'cover', border: '2px solid var(--primary-color)', cursor: 'pointer' }} onClick={() => setPreviewImg(cIn.photoUrl)} title="Ảnh check-in (click xem)" onError={(e) => { e.target.onerror = null; e.target.src = 'https://placehold.co/100x100?text=No+Photo'; }} />
            ) : <span style={{fontSize: 10, color: '#ccc'}}>—</span>}
          </Space>
        );
      }
    },
    {
      title: 'Ghi chú',
      dataIndex: 'note',
      key: 'note',
      ellipsis: true,
      render: (text) => <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{text || 'Không có'}</span>
    },
    {
      title: 'Trạng thái',
      key: 'status',
      width: 130,
      render: (_, record) => (
        <div>
          <StatusTag status={record.status} />
          {record.approvedBy && <div style={{ fontSize: 10, color: 'var(--text-secondary)', marginTop: 3 }}>bởi {record.approvedBy}</div>}
          {record.khac?.length > 0 && (
            <div
              style={{ fontSize: 11, marginTop: 4, fontWeight: record.soChoKhac ? 600 : 400,
                color: record.soChoKhac ? 'var(--warning-color)' : 'var(--text-secondary)', cursor: 'pointer' }}
              title="Bấm để xem đủ các lượt chấm công trong ngày"
            >
              +{record.khac.length} lượt khác{record.soChoKhac ? ` · ${record.soChoKhac} chờ duyệt` : ''}
            </div>
          )}
        </div>
      )
    },
    {
      title: 'Hành động',
      key: 'actions',
      width: 160,   // Sửa + từ chối + duyệt + xóa: khai đúng bề rộng thật để cột không tự nới
      fixed: 'right',
      className: 'no-row-click',
      render: (_, record) => (
        <Space size={2}>
          <Button size="small" type="text" icon={<EditOutlined style={{ color: 'var(--primary-color)' }} />} onClick={() => openEdit(record)}>Sửa</Button>
          {record.status === 'PENDING' && (
            <>
              <Button size="small" danger ghost icon={<CloseCircleOutlined />} onClick={() => handleReject(record)} />
              <Button size="small" type="primary" icon={<CheckCircleOutlined />} style={{ backgroundColor: 'var(--primary-color)', borderColor: 'var(--primary-color)' }} onClick={() => handleApprove(record)} />
            </>
          )}
          <Popconfirm title={record.records?.length > 1 ? `Xóa cả ${record.records.length} lượt chấm công của ngày này?` : 'Xóa bản ghi này?'} onConfirm={() => handleDelete(record)} okText="Xóa" cancelText="Hủy" okButtonProps={{ danger: true }}>
            <Button size="small" type="text" icon={<DeleteOutlined style={{ color: 'var(--danger-color)' }} />} />
          </Popconfirm>
        </Space>
      )
    }
  ];

  // Detail Drawer content
  const detailUser = detailRecord ? getUserById(detailRecord.userId) : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {hopLyDo}
      {hopChiTinhCong}
      <DaiSoLieu items={[
        { nhan: 'Tổng bản ghi', giaTri: stats.total },
        { nhan: 'Chờ duyệt', giaTri: stats.pending, ton: 'cho' },
        { nhan: 'Đã duyệt', giaTri: stats.approved, ton: 'dat' },
        { nhan: 'Đã từ chối', giaTri: stats.rejected, ton: 'loi' },
      ]} />

      {/* Filter + Add */}
      <div className="premium-card" style={{ padding: '16px 20px' }}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <Search placeholder="Tìm theo tên nhân sự..." allowClear style={{ width: 220 }} onChange={e => setSearch(e.target.value)} prefix={<SearchOutlined style={{ color: 'var(--text-secondary)' }} />} />
            <Select value={deptFilter} onChange={setDeptFilter} style={{ width: 160 }} options={[{ value: 'ALL', label: 'Tất cả phòng ban' }, ...departments.map(d => ({ value: d.id, label: d.name }))]} />
            <Select value={statusFilter} onChange={setStatusFilter} style={{ width: 150 }} options={[{ value: 'ALL', label: 'Tất cả trạng thái' }, { value: 'PENDING', label: 'Chờ duyệt' }, { value: 'APPROVED', label: 'Đã duyệt' }, { value: 'REJECTED', label: 'Đã từ chối' }]} />
            <DatePicker
              picker="month"
              value={thang}
              format="[Tháng] MM/YYYY"
              allowClear={false}
              disabledDate={(d) => d && d.isAfter(dayjs(), 'month')}
              onChange={(d) => d && setThang(d.startOf('month'))}
              style={{ width: 160 }}
            />
            <Button type="primary" danger icon={<DownloadOutlined />} onClick={handleExportExcel}>Xuất báo cáo (Excel)</Button>
            <span style={{ fontSize: 13, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center' }}>
              Hiển thị <strong style={{ color: 'var(--text-primary)', margin: '0 4px' }}>{filtered.length}</strong> / {tongNgayCong} ngày công
            </span>
          </div>
          <Button type="primary" icon={<PlusOutlined />} style={{ backgroundColor: 'var(--primary-color)', borderColor: 'var(--primary-color)' }} onClick={openAdd}>Thêm Chấm công</Button>
        </div>
      </div>

      {choThangKhac.length > 0 && (
        <Alert
          type="warning"
          showIcon
          title={
            <span>
              Còn lượt chờ duyệt ở tháng khác:{' '}
              {choThangKhac.map(([t, so], i) => (
                <React.Fragment key={t}>
                  {i > 0 && ', '}
                  <Button type="link" size="small" style={{ padding: 0, height: 'auto' }}
                    onClick={() => setThang(dayjs(t + '-01'))}>
                    tháng {dayjs(t + '-01').format('MM/YYYY')} ({so} lượt)
                  </Button>
                </React.Fragment>
              ))}
            </span>
          }
        />
      )}

      {/* Table */}
      <div className="premium-card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <ClockCircleOutlined style={{ color: 'var(--primary-color)', fontSize: 16 }} />
          <h3 style={{ margin: 0, color: 'var(--text-primary)' }}>Danh sách Chấm công Ngoại tuyến</h3>
          {stats.pending > 0 && (
            <Popconfirm
              title={`Duyệt tất cả ${stats.pending} ngày công đang chờ?`}
              description={
                <div style={{ maxWidth: 300 }}>
                  Theo bộ lọc phòng ban, tên và khoảng ngày đang chọn — gồm cả các trang chưa mở.
                  Điểm tính như duyệt từng lượt. Lượt nào đáng ngờ thì từ chối riêng trước rồi hãy bấm.
                </div>
              }
              okText="Duyệt tất cả"
              cancelText="Hủy"
              onConfirm={duyetTatCa}
            >
              <Button
                type="primary"
                icon={<CheckCircleOutlined />}
                loading={dangDuyetTatCa}
                disabled={hangLoat.dangChay}
                style={{ marginLeft: 'auto', backgroundColor: '#059669', borderColor: '#059669' }}
              >
                Duyệt tất cả ({stats.pending})
              </Button>
            </Popconfirm>
          )}
        </div>
        {hangLoat.thanh}
        <Table
          dataSource={filtered}
          columns={columns}
          rowKey="id"
          size="small"
          loading={loading}
          rowSelection={hangLoat.rowSelection}
          onRow={rowClick(openDetail)}
          /* Bảng trống vì đang lọc "Chờ duyệt" trong khi ô thống kê vẫn đếm bản
             ghi đã duyệt — người xem tưởng chấm công không vào. Nói rõ ngay tại chỗ. */
          locale={{ emptyText: (statusFilter === 'PENDING' && !loading && stats.total > 0)
            ? <div style={{ padding: '24px 0', color: 'var(--text-secondary)' }}>
                Không có bản ghi nào chờ duyệt. {stats.total} bản ghi khác đã duyệt hoặc từ chối nên không hiện ở bộ lọc này.
                <div style={{ marginTop: 8 }}><Button size="small" onClick={() => setStatusFilter('ALL')}>Xem tất cả trạng thái</Button></div>
              </div>
            : undefined }}
          /* Phân trang do máy chủ quyết định: antd chỉ vẽ thanh điều hướng,
             không tự cắt mảng — mảng nhận về đã là đúng một trang rồi. */
          pagination={{
            current: trang,
            pageSize: coSo,
            total: tongNgayCong,
            showSizeChanger: true,
            pageSizeOptions: [15, 30, 50, 100],
            showTotal: (t) => `${t} ngày công`,
            onChange: (p, s) => { setTrang(p); setCoSo(s); },
          }}
          scroll={{ x: 'max-content' }}
          style={{ padding: '8px' }}
        />
      </div>

      {/* Detail Drawer */}
      <Drawer
        title={null}
        placement="right"
        width={480}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        styles={{ body: { padding: 0 } }}
      >
        {detailRecord && detailUser && (
          <div>
            {/* Gradient Header */}
            <div style={{ background: 'linear-gradient(135deg, #10b981 0%, #3b82f6 100%)', padding: '32px 28px', position: 'relative', overflow: 'hidden' }}>
              <div style={{ position: 'absolute', top: -30, right: -30, width: 120, height: 120, borderRadius: '50%', background: 'rgba(255,255,255,0.1)' }} />
              <Space size={16} align="start">
                <Avatar src={anhThuNho(detailUser.avatar)} size={64} style={{ border: '3px solid rgba(255,255,255,0.5)' }} />
                <div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: '#fff', fontFamily: 'Inter, sans-serif' }}>{detailUser.name}</div>
                  <div style={{ color: 'rgba(255,255,255,0.8)', fontSize: 13 }}>{detailUser.role} • {getDeptName(detailUser.deptId)}</div>
                </div>
              </Space>
            </div>

            <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 20 }}>
                {detailRecord.checkinRecord && (
                  <div className="premium-card" style={{ padding: 16 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--success-color)', letterSpacing: 1, marginBottom: 12 }}>THÔNG TIN CHECK-IN</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                        <ClockCircleOutlined style={{ color: 'var(--primary-color)', marginTop: 2 }} />
                        <div>
                          <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Thời gian</div>
                          <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{new Date(detailRecord.checkinRecord.checkinTime).toLocaleString('vi-VN')}</div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                        <EnvironmentOutlined style={{ color: '#ef4444', marginTop: 2 }} />
                        <div>
                          <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Vị trí GPS</div>
                          <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{detailRecord.checkinRecord.gpsLocation || detailRecord.checkinRecord.address || 'Không xác định'}</div>
                        </div>
                      </div>
                      {detailRecord.checkinRecord.note && (
                        <div style={{ padding: '10px 14px', background: 'var(--bg-secondary)', borderRadius: 8, borderLeft: '3px solid var(--primary-color)', fontSize: 13, color: 'var(--text-primary)' }}>
                          {detailRecord.checkinRecord.note}
                        </div>
                      )}
                      {coTheChiTinhCong(detailUser, detailRecord.checkinRecord) && (() => {
                        const l = detailRecord.checkinRecord;
                        const nhan = nhanChiTinhCong(l);
                        if (!nhan) {
                          return (
                            <Button icon={<ClockCircleOutlined />} onClick={() => moChiTinhCong(l)} style={{ alignSelf: 'flex-start' }}>
                              {l.status === 'PENDING' ? 'Duyệt chỉ tính công' : 'Chỉ tính công (không tính đúng giờ)'}
                            </Button>
                          );
                        }
                        return (
                          <div style={{ padding: '10px 14px', borderRadius: 8, border: '1px solid rgba(217,119,6,0.4)', background: 'rgba(217,119,6,0.06)' }}>
                            <div style={{ fontSize: 12, fontWeight: 700, color: '#b45309' }}>{nhan}</div>
                            {l.chiTinhCongLyDo && <div style={{ fontSize: 13, marginTop: 4, color: 'var(--text-primary)', whiteSpace: 'pre-wrap' }}>{l.chiTinhCongLyDo}</div>}
                            <Space size={4} style={{ marginTop: 8 }}>
                              <Button size="small" onClick={() => moChiTinhCong(l)}>Đổi</Button>
                              <Popconfirm title="Bỏ chỉ tính công?" description="Điểm lượt vào này tính lại theo giờ chấm." okText="Bỏ" cancelText="Hủy" onConfirm={() => boChiTinhCong(l)}>
                                <Button size="small" type="link">Bỏ chỉ tính công</Button>
                              </Popconfirm>
                            </Space>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                )}

                {detailRecord.checkoutRecord && (
                  <div className="premium-card" style={{ padding: 16 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--info-color)', letterSpacing: 1, marginBottom: 12 }}>THÔNG TIN CHECK-OUT</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                        <ClockCircleOutlined style={{ color: 'var(--primary-color)', marginTop: 2 }} />
                        <div>
                          <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Thời gian</div>
                          <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{new Date(detailRecord.checkoutRecord.checkinTime).toLocaleString('vi-VN')}</div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                        <EnvironmentOutlined style={{ color: '#ef4444', marginTop: 2 }} />
                        <div>
                          <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Vị trí GPS</div>
                          <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{detailRecord.checkoutRecord.gpsLocation || detailRecord.checkoutRecord.address || 'Không xác định'}</div>
                        </div>
                      </div>
                      {detailRecord.checkoutRecord.note && (
                        <div style={{ padding: '10px 14px', background: 'var(--bg-secondary)', borderRadius: 8, borderLeft: '3px solid var(--primary-color)', fontSize: 13, color: 'var(--text-primary)' }}>
                          {detailRecord.checkoutRecord.note}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Photo comparison */}
                {(detailRecord.checkinRecord?.photoUrl || detailRecord.checkoutRecord?.photoUrl) && (
                  <div className="premium-card" style={{ padding: 16 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', letterSpacing: 1, marginBottom: 12 }}>SO SÁNH NHẬN DẠNG</div>
                    <Row gutter={12}>
                      <Col span={detailRecord.checkinRecord?.photoUrl && detailRecord.checkoutRecord?.photoUrl ? 8 : 12}>
                        <div style={{ textAlign: 'center', fontSize: 11, color: 'var(--text-secondary)', marginBottom: 8 }}>Ảnh hồ sơ</div>
                        <img src={anhXemLon(detailUser.avatar)} alt="profile" style={{ width: '100%', height: 160, objectFit: 'cover', borderRadius: 10, border: '2px solid var(--border-color)', cursor: 'zoom-in' }} onClick={() => setPreviewImg(detailUser.avatar)} />
                      </Col>
                      {detailRecord.checkinRecord?.photoUrl && (
                        <Col span={detailRecord.checkinRecord?.photoUrl && detailRecord.checkoutRecord?.photoUrl ? 8 : 12}>
                          <div style={{ textAlign: 'center', fontSize: 11, color: 'var(--primary-color)', marginBottom: 8, fontWeight: 600 }}>Ảnh Check-in</div>
                          <img src={anhXemLon(detailRecord.checkinRecord.photoUrl)} alt="checkin" style={{ width: '100%', height: 160, objectFit: 'cover', borderRadius: 10, border: '2px solid var(--primary-color)', cursor: 'zoom-in' }} onClick={() => setPreviewImg(detailRecord.checkinRecord.photoUrl)} />
                        </Col>
                      )}
                      {detailRecord.checkoutRecord?.photoUrl && (
                        <Col span={detailRecord.checkinRecord?.photoUrl && detailRecord.checkoutRecord?.photoUrl ? 8 : 12}>
                          <div style={{ textAlign: 'center', fontSize: 11, color: '#ef4444', marginBottom: 8, fontWeight: 600 }}>Ảnh Check-out</div>
                          <img src={anhXemLon(detailRecord.checkoutRecord.photoUrl)} alt="checkout" style={{ width: '100%', height: 160, objectFit: 'cover', borderRadius: 10, border: '2px solid #ef4444', cursor: 'zoom-in' }} onClick={() => setPreviewImg(detailRecord.checkoutRecord.photoUrl)} />
                        </Col>
                      )}
                    </Row>
                  </div>
                )}

                {/* Mọi lượt trong ngày — ngày có nhiều lượt vào/ra thì dòng trên bảng
                    chỉ hiện lượt vào đầu và lượt ra cuối, phần còn lại xem và duyệt ở đây */}
                {detailRecord.records?.length > 2 || detailRecord.khac?.length > 0 ? (
                  <div>
                    <Divider orientation="left" style={{ fontSize: 13, margin: '4px 0 12px' }}>
                      Tất cả lượt chấm công trong ngày ({detailRecord.records.length})
                    </Divider>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {detailRecord.records.map((l) => {
                        // Đánh số khi trong ngày có nhiều lượt cùng loại, vd. về nhưng bấm nhầm Vào
                        const cungLoai = detailRecord.records.filter((x) => (x.actionType === 'CHECK_OUT') === (l.actionType === 'CHECK_OUT'));
                        const lan = cungLoai.length > 1 ? ` lần ${cungLoai.indexOf(l) + 1}` : '';
                        return (
                        <div key={l.id} style={{ border: '1px solid var(--border-color)', borderRadius: 10, padding: '10px 12px',
                          display: 'flex', gap: 10, alignItems: 'flex-start',
                          background: l.status === 'PENDING' ? 'rgba(245, 158, 11, 0.06)' : 'transparent' }}>
                          {l.photoUrl ? (
                            <img src={anhThuNho(l.photoUrl)} alt="" onClick={() => setPreviewImg(l.photoUrl)}
                              style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 8, cursor: 'zoom-in', flex: '0 0 auto' }} />
                          ) : null}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                              <Tag color={l.actionType === 'CHECK_OUT' ? 'blue' : 'green'} style={{ marginInlineEnd: 0 }}>
                                {l.actionType === 'CHECK_OUT' ? 'Ra' : 'Vào'}{lan}
                              </Tag>
                              <b style={{ fontSize: 13 }}>{new Date(l.checkinTime).toLocaleString('vi-VN')}</b>
                              <StatusTag status={l.status} />
                              <NhanGuiCham luot={l} />
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 3 }}>
                              <EnvironmentOutlined style={{ marginRight: 4 }} />{l.gpsLocation || l.address || 'Không xác định'}
                            </div>
                            <KhoangCach met={l.distanceToOffice} />
                            {l.note && <div style={{ fontSize: 12, marginTop: 3 }}>“{l.note}”</div>}
                            {l.status === 'REJECTED' && l.rejectReason && (
                              <div style={{ fontSize: 12, marginTop: 3, color: 'var(--danger-color)' }}>Lý do từ chối: {l.rejectReason}</div>
                            )}
                            {nhanChiTinhCong(l) && (
                              <div style={{ fontSize: 12, marginTop: 3, color: '#b45309' }}>
                                {nhanChiTinhCong(l)}{l.chiTinhCongLyDo ? `: ${l.chiTinhCongLyDo}` : ''}
                              </div>
                            )}
                          </div>
                          {l.status === 'PENDING' && (
                            <Space size={4} style={{ flex: '0 0 auto' }}>
                              <Button size="small" danger ghost icon={<CloseCircleOutlined />} onClick={() => xuLyMotLuot(l, false)} title="Từ chối lượt này" />
                              <Button size="small" type="primary" icon={<CheckCircleOutlined />} onClick={() => xuLyMotLuot(l, true)} title="Duyệt lượt này"
                                style={{ backgroundColor: 'var(--primary-color)', borderColor: 'var(--primary-color)' }} />
                            </Space>
                          )}
                        </div>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                {/* Actions: áp cho MỌI lượt đang chờ của ngày */}
                {detailRecord.status === 'PENDING' && (() => {
                  const soCho = (detailRecord.records || []).filter((x) => x.status === 'PENDING').length;
                  return (
                    <Space style={{ width: '100%' }}>
                      <Button danger ghost icon={<CloseCircleOutlined />} style={{ flex: 1 }} onClick={() => handleReject(detailRecord)}>
                        {soCho > 1 ? `Từ chối cả ${soCho} lượt chờ` : 'Từ chối'}
                      </Button>
                      <Button type="primary" icon={<CheckCircleOutlined />} style={{ flex: 1, backgroundColor: 'var(--primary-color)', borderColor: 'var(--primary-color)' }} onClick={() => handleApprove(detailRecord)}>
                        {soCho > 1 ? `Duyệt cả ${soCho} lượt chờ` : 'Phê duyệt'}
                      </Button>
                    </Space>
                  );
                })()}
            </div>
          </div>
        )}
      </Drawer>

      {/* Thêm chấm công tay / Sửa trạng thái */}
      <Modal
        title={editingRecord ? 'Chỉnh sửa Bản ghi Chấm công' : 'Thêm chấm công tay'}
        open={modalOpen}
        onOk={handleSave}
        onCancel={() => setModalOpen(false)}
        okText={editingRecord ? 'Lưu thay đổi' : 'Thêm chấm công'}
        cancelText="Hủy"
        confirmLoading={dangLuu}
        okButtonProps={{ style: { backgroundColor: 'var(--primary-color)', borderColor: 'var(--primary-color)' } }}
        width={520}
      >
        {editingRecord ? (
          <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
            <Form.Item name="userId" label="Nhân sự">
              <Select disabled options={users.map(u => ({ value: u.id, label: u.name }))} />
            </Form.Item>
            <Row gutter={12}>
              <Col span={12}>
                <Form.Item name="gioVao" label="Giờ vào"
                  extra={luotSua.vao ? null : 'Ngày này chưa có giờ vào — dùng Thêm chấm công tay.'}>
                  <TimePicker format="HH:mm" style={{ width: '100%' }} needConfirm={false} disabled={!luotSua.vao} allowClear={false} />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="gioRa" label="Giờ ra"
                  extra={luotSua.ra ? null : 'Ngày này chưa có giờ ra — dùng Thêm chấm công tay.'}>
                  <TimePicker format="HH:mm" style={{ width: '100%' }} needConfirm={false} disabled={!luotSua.ra} allowClear={false} />
                </Form.Item>
              </Col>
            </Row>
            <Form.Item
              name="lyDoSuaGio"
              label="Lý do sửa giờ"
              dependencies={['gioVao', 'gioRa']}
              rules={[({ getFieldsValue }) => ({
                validator(_, v) {
                  if (luotDoiGio(getFieldsValue()).length && !(v || '').trim()) {
                    return Promise.reject(new Error('Đã đổi giờ thì phải ghi lý do'));
                  }
                  return Promise.resolve();
                },
              })]}
            >
              <Input.TextArea rows={2} maxLength={300} placeholder="Ví dụ: tới lúc 08:45, app chậm 08:46 mới nhận" />
            </Form.Item>
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 16 }}
              title="Sửa giờ vào thì hệ thống tự tính lại điểm đúng giờ / đi muộn của ngày đó: gỡ đúng khoản cũ rồi tính theo giờ mới. Sửa giờ ra qua hoặc về dưới 20:00 thì cộng / thu lại tăng ca. Giờ cũ và lý do được lưu vào ghi chú, nhân sự thấy khoản điểm trong mục Thông báo."
            />
            <Form.Item name="status" label="Trạng thái">
              <Select options={[{ value: 'PENDING', label: 'Chờ duyệt' }, { value: 'APPROVED', label: 'Đã duyệt' }, { value: 'REJECTED', label: 'Đã từ chối' }]} />
            </Form.Item>
            <Form.Item noStyle dependencies={['status']}>
              {({ getFieldValue }) => getFieldValue('status') === 'REJECTED' && getFieldValue('status') !== editingRecord?.status && (
                <Form.Item name="rejectReason" label="Lý do từ chối (nhân sự thấy trên app)"
                           rules={[{ required: true, whitespace: true, message: 'Nhập lý do để nhân sự biết vì sao bị từ chối.' }]}>
                  <Input.TextArea rows={2} maxLength={500} showCount />
                </Form.Item>
              )}
            </Form.Item>
          </Form>
        ) : (
          <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
            <Form.Item name="userId" label="Nhân sự" rules={[{ required: true, message: 'Chọn nhân sự' }]}>
              <Select
                showSearch
                placeholder="Gõ tên để tìm (không dấu cũng được)"
                filterOption={(go, o) => khopTen(go, o?.label)}
                options={nguoiChamCong.map(u => ({ value: u.id, label: `${u.name} · ${getDeptName(u.deptId)}` }))}
              />
            </Form.Item>
            <Form.Item name="ngay" label="Ngày chấm công" rules={[{ required: true, message: 'Chọn ngày' }]}>
              <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} allowClear={false}
                disabledDate={(d) => d && d.isAfter(dayjs(), 'day')} />
            </Form.Item>
            <Row gutter={12}>
              <Col span={12}>
                <Form.Item name="gioVao" label="Giờ vào">
                  <TimePicker format="HH:mm" style={{ width: '100%' }} placeholder="Ví dụ 08:30" needConfirm={false} />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item
                  name="gioRa"
                  label="Giờ ra"
                  dependencies={['gioVao']}
                  rules={[({ getFieldValue }) => ({
                    validator(_, gioRa) {
                      const gioVao = getFieldValue('gioVao');
                      if (!gioRa && !gioVao) return Promise.reject(new Error('Nhập ít nhất giờ vào hoặc giờ ra'));
                      if (gioRa && gioVao && !gioRa.isAfter(gioVao, 'minute')) return Promise.reject(new Error('Giờ ra phải sau giờ vào'));
                      return Promise.resolve();
                    },
                  })]}
                >
                  <TimePicker format="HH:mm" style={{ width: '100%' }} placeholder="Ví dụ 17:30" needConfirm={false} />
                </Form.Item>
              </Col>
            </Row>
            <Form.Item name="ghiChu" label="Lý do thêm tay" rules={[{ required: true, whitespace: true, message: 'Nhập lý do' }]}>
              <Input.TextArea rows={2} maxLength={300} placeholder="Ví dụ: Quên chấm công, điện thoại hỏng, mất mạng…" />
            </Form.Item>
            {luotTrungNgay.length > 0 && (
              <Alert
                type="warning"
                showIcon
                style={{ marginBottom: 12 }}
                message={`Ngày ${ngayThem?.format('DD/MM/YYYY')} người này đã có ${luotTrungNgay.length} lượt chấm công. Kiểm tra lại có chọn nhầm ngày không.`}
                description={(
                  <div style={{ fontSize: 12 }}>
                    {luotTrungNgay.map((l) => (
                      <div key={l.id}>
                        {l.actionType === 'CHECK_OUT' ? 'Ra' : 'Vào'} {dayjs(l.checkinTime).format('HH:mm')}
                        {' · '}{l.status === 'APPROVED' ? 'đã duyệt' : 'chờ duyệt'}
                        {l.checkinType === 'MANUAL' ? ' · Admin thêm tay' : ''}
                      </div>
                    ))}
                    {coVaoCoSan && (
                      <div style={{ marginTop: 6 }}>
                        Vẫn thêm được. Lượt vào thêm tay sớm hơn lượt vào đã duyệt chỉ ghi công, không tính điểm lần nữa.
                        Muốn đổi giờ hay điểm của lượt đang có thì bấm Sửa ở dòng ngày đó.
                      </div>
                    )}
                  </div>
                )}
              />
            )}
            <Alert
              type="info"
              showIcon
              message="Lượt thêm tay được duyệt ngay, ghi vào bảng công. Sale và Trưởng phòng được tính điểm như duyệt chấm công (đúng giờ +5, muộn −5, thứ Bảy không tính); Văn phòng chỉ ghi công, không có điểm. Nếu hôm đó đã bị chốt vắng không phép, hệ thống tự bỏ dấu vắng (và hoàn điểm nếu có)."
            />
          </Form>
        )}
      </Modal>

      {/* Full-screen image preview */}
      {previewImg && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, cursor: 'zoom-out' }} onClick={() => setPreviewImg(null)}>
          <img src={anhXemLon(previewImg)} alt="preview" style={{ maxWidth: '80vw', maxHeight: '80vh', borderRadius: 16, boxShadow: '0 0 60px rgba(0,0,0,0.8)' }} />
          <div style={{ position: 'absolute', top: 24, right: 24, color: '#fff', fontSize: 13, background: 'rgba(0,0,0,0.5)', padding: '6px 14px', borderRadius: 20 }}>Nhấp để đóng</div>
        </div>
      )}
    </div>
  );
};

export const ManageAttendance = () => (
  <Tabs
    defaultActiveKey="bang"
    items={[
      { key: 'bang',  label: <span><TableOutlined /> Bảng công tháng</span>, children: <BangCongThang /> },
      { key: 'logs',  label: <span><ClockCircleOutlined /> Duyệt chấm công</span>,  children: <AttendanceLogs /> },
      { key: 'leave', label: <span><CalendarOutlined /> Đơn xin vắng</span>, children: <LeaveRequests /> },
    ]}
  />
);
