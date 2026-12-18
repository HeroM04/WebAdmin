import React, { createContext, useState, useEffect } from 'react';
import { apiClient } from '../utils/apiClient';
import { useKiemTraPhien } from '../utils/useKiemTraPhien';
import { layRefreshToken, layToken, luuPhien, xoaPhien } from '../utils/phienDangNhap';
import { Client } from '@stomp/stompjs';
import SockJS from 'sockjs-client';
import { notification } from 'antd';

export const AppContext = createContext();

export const AppProvider = ({ children }) => {
  const [departments, setDepartments] = useState(() => {
    const saved = localStorage.getItem('kpi_departments');
    return saved ? JSON.parse(saved) : [];
  });

  const [users, setUsers] = useState(() => {
    const saved = localStorage.getItem('kpi_users');
    return saved ? JSON.parse(saved) : [];
  });

  const [kpiScores, setKpiScores] = useState(() => {
    const saved = localStorage.getItem('kpi_scores');
    return saved ? JSON.parse(saved) : [];
  });

  const [deals, setDeals] = useState(() => {
    const saved = localStorage.getItem('kpi_deals');
    return saved ? JSON.parse(saved) : [];
  });

  /**
   * Danh sách chấm công CHỜ DUYỆT (không phải toàn bộ bảng chấm công).
   *
   * Bảng chấm công là bảng lớn nhất hệ thống — 200 nhân sự chấm công hằng ngày
   * là hơn 100.000 dòng một năm — nên không thể kéo hết lên trình duyệt. Trang
   * Quản lý chấm công tự gọi bản phân trang riêng; ở đây chỉ giữ phần chờ duyệt
   * để dựng huy hiệu đỏ và danh sách việc cần làm.
   */
  const [attendance, setAttendance] = useState(() => {
    const saved = localStorage.getItem('kpi_attendance');
    return saved ? JSON.parse(saved) : [];
  });

  /** Số ngày công tháng này / tháng trước — máy chủ đếm sẵn cho bảng điều khiển. */
  const [chamCongThongKe, setChamCongThongKe] = useState({
    thangNay: 0, thangTruoc: 0, choDuyet: 0,
  });

  const [posts, setPosts] = useState(() => {
    const saved = localStorage.getItem('kpi_posts');
    return saved ? JSON.parse(saved) : [];
  });

  const [meetings, setMeetings] = useState(() => {
    const saved = localStorage.getItem('kpi_meetings');
    return saved ? JSON.parse(saved) : [];
  });

  const [feedbacks, setFeedbacks] = useState(() => {
    const saved = localStorage.getItem('kpi_feedback_v2');
    return saved ? JSON.parse(saved) : [];
  });

  const [trainingSessions, setTrainingSessions] = useState(() => {
    const saved = localStorage.getItem('kpi_training_sessions');
    return saved ? JSON.parse(saved) : [];
  });

  const [oneOnOneTrainings, setOneOnOneTrainings] = useState(() => {
    const saved = localStorage.getItem('kpi_one_on_one');
    return saved ? JSON.parse(saved) : [];
  });

  const [currentUser, setCurrentUser] = useState(() => {
    const saved = localStorage.getItem('kpi_current_user');
    return saved ? JSON.parse(saved) : null;
  });

  const [isAuthenticated, setIsAuthenticated] = useState(() => {
    return localStorage.getItem('kpi_is_auth') === 'true';
  });



  // Sync state to localStorage on changes
  useEffect(() => {
    if (isAuthenticated && !currentUser) {
      // Bị hỏng state lưu trong localStorage -> Ép đăng nhập lại
      localStorage.removeItem('kpi_is_auth');
      setIsAuthenticated(false);
    }
  }, [isAuthenticated, currentUser]);

  useEffect(() => {
    localStorage.setItem('kpi_departments', JSON.stringify(departments));
  }, [departments]);

  useEffect(() => {
    localStorage.setItem('kpi_users', JSON.stringify(users));
  }, [users]);

  useEffect(() => {
    localStorage.setItem('kpi_scores', JSON.stringify(kpiScores));
  }, [kpiScores]);

  useEffect(() => {
    localStorage.setItem('kpi_deals', JSON.stringify(deals));
  }, [deals]);

  useEffect(() => {
    localStorage.setItem('kpi_attendance', JSON.stringify(attendance));
  }, [attendance]);

  useEffect(() => {
    localStorage.setItem('kpi_posts', JSON.stringify(posts));
  }, [posts]);

  useEffect(() => {
    localStorage.setItem('kpi_meetings', JSON.stringify(meetings));
  }, [meetings]);

  useEffect(() => {
    localStorage.setItem('kpi_feedback_v2', JSON.stringify(feedbacks));
  }, [feedbacks]);

  useEffect(() => {
    localStorage.setItem('kpi_training_sessions', JSON.stringify(trainingSessions));
  }, [trainingSessions]);

  useEffect(() => {
    localStorage.setItem('kpi_one_on_one', JSON.stringify(oneOnOneTrainings));
  }, [oneOnOneTrainings]);

  useEffect(() => {
    localStorage.setItem('kpi_current_user', JSON.stringify(currentUser));
  }, [currentUser]);

  useEffect(() => {
    localStorage.setItem('kpi_is_auth', isAuthenticated);
    let client = null;
    
    if (isAuthenticated && localStorage.getItem('kpi_access_token')) {
      fetchInitialData();
      
      const token = localStorage.getItem('kpi_access_token');
      
      // Lấy URL WS từ biến môi trường Vite
      // .env.production → wss://api.trilongland.vn/ws
      // .env.development → http://localhost:8088/ws
      let wsUrl = import.meta.env.VITE_WS_URL || 'https://api.trilongland.vn/ws';

      // Nếu cấu hình dạng tương đối (vd "/ws" khi chạy sau nginx/Docker)
      // → ghép với origin hiện tại để SockJS có URL tuyệt đối hợp lệ
      if (wsUrl.startsWith('/')) {
        wsUrl = window.location.origin + wsUrl;
      }

      // Đảm bảo dùng HTTPS nếu web đang chạy trên HTTPS
      if (window.location.protocol === 'https:') {
        wsUrl = wsUrl.replace('http://', 'https://');
      }

      client = new Client({
        webSocketFactory: () => new SockJS(wsUrl),
        connectHeaders: { Authorization: `Bearer ${token}` },
        // Mỗi lần nối lại lấy token mới nhất — token tự gia hạn mỗi giờ, máy chủ
        // từ chối nối kênh khi phiên đã bị đăng xuất mọi thiết bị.
        beforeConnect: (c) => {
          const moi = layToken();
          if (moi) c.connectHeaders = { Authorization: `Bearer ${moi}` };
        },
        reconnectDelay: 5000,
        onConnect: (frame) => {
          console.log('✅ [STOMP] Connected to WebSocket successfully:', frame);
          client.subscribe('/topic/admin/requests', (msg) => {
            // Máy chủ báo loại yêu cầu vừa gửi lên, nhờ đó chỉ tải lại đúng
            // danh sách đó thay vì kéo lại toàn bộ dữ liệu công ty.
            const THEO_LOAI = {
              POST:     ['posts'],
              DEAL:     ['deals'],
              FEEDBACK: ['feedbacks'],
              MEETING:  ['meetings'], // Sale tự xóa báo cáo đang chờ → bỏ khỏi hàng chờ, khỏi duyệt nhầm
              LEAVE:    [],        // tab Đơn xin vắng tự tải danh sách riêng
              REFERRAL: [],        // tab Đơn giới thiệu cũng vậy
            };
            let canTai = null;

            if (msg.body) {
              try {
                const data = JSON.parse(msg.body);
                canTai = THEO_LOAI[data.type] ?? null;
                if (data.message) {
                  notification.info({
                    message: 'Có cập nhật mới',
                    description: data.message,
                    placement: 'bottomRight',
                    duration: 5
                  });
                }
              } catch (e) {
                // Thân tin nhắn không phải JSON (ví dụ chuỗi "NEW_REQUEST")
                notification.info({
                  message: 'Có cập nhật mới',
                  description: 'Hệ thống vừa nhận được dữ liệu mới!',
                  placement: 'bottomRight',
                  duration: 5
                });
              }
            }

            // Chờ nửa giây cho máy chủ ghi xong rồi mới tải lại.
            // Không nhận ra loại thì mới đành tải lại tất cả.
            setTimeout(() => {
              if (canTai === null) fetchInitialData();
              else if (canTai.length > 0) refresh(...canTai);
            }, 500);
          });

          // Lắng nghe riêng kênh Thực chiến để cập nhật State trực tiếp mượt mà theo yêu cầu
          client.subscribe('/topic/thuc-chien/admin', (msg) => {
            if (msg.body) {
              try {
                const newData = JSON.parse(msg.body);
                console.log('Nhận được dữ liệu thực chiến mới:', newData);
                // Functional state update: Đẩy data mới lên đầu bảng mà không cần fetch lại
                setMeetings(prevData => {
                  const exists = prevData.some(item => item.id === newData.id);
                  return exists ? prevData : [newData, ...prevData];
                });
                notification.success({
                  message: '🔔 Thực chiến mới',
                  description: 'Hệ thống vừa cập nhật trực tiếp dữ liệu vào bảng!',
                  placement: 'bottomRight',
                  duration: 3
                });
              } catch (e) {
                console.error('Lỗi khi parse dữ liệu thực chiến:', e);
              }
            }
          });
        },
        onStompError: (frame) => {
          console.error('❌ [STOMP] Broker reported error:', frame.headers['message']);
          console.error('❌ [STOMP] Additional details:', frame.body);
        },
        onWebSocketError: (event) => {
          console.error('❌ [STOMP] WebSocket connection error:', event);
        },
        onDisconnect: () => {
          console.log('⚠️ [STOMP] Disconnected from WebSocket');
        }
      });
      client.activate();
    }
    
    return () => {
      if (client) {
        client.deactivate();
      }
    };
  }, [isAuthenticated]);

  // Máy này bị đăng xuất từ xa (đổi mật khẩu, "đăng xuất mọi thiết bị", khóa tài
  // khoản) thì về trang đăng nhập trong vòng một phút, không đợi bấm gì.
  useKiemTraPhien(isAuthenticated);

  /**
   * Số ngày công của tháng này và tháng trước, để bảng điều khiển vẽ xu hướng.
   *
   * Máy chủ đếm giúp bằng một câu GROUP BY, web không phải kéo bản ghi về đếm
   * tay — chỗ này từng là lý do phải nạp cả bảng chấm công lên trình duyệt.
   * Gọi với size=1 vì chỉ lấy phần `stats`, không quan tâm bản ghi.
   */
  const layThongKeChamCong = async () => {
    const thang = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const nay = new Date();
    const truoc = new Date(nay.getFullYear(), nay.getMonth() - 1, 1);
    const [a, b] = await Promise.all([
      apiClient.getRaw(`/attendance?size=1&month=${thang(nay)}`).catch(() => null),
      apiClient.getRaw(`/attendance?size=1&month=${thang(truoc)}`).catch(() => null),
    ]);
    return {
      thangNay: a?.stats?.total ?? 0,
      thangTruoc: b?.stats?.total ?? 0,
      choDuyet: a?.stats?.pending ?? 0,
    };
  };

  const fetchInitialData = async () => {
    try {
      const [
        departmentsData,
        usersData,
        dealsData,
        attendanceData,
        postsData,
        meetingsData,
        feedbacksData,
        trainingData,
        oneOnOneData,
        kpiScoresData,
        thongKeChamCong
      ] = await Promise.all([
        apiClient.get('/departments').catch(() => []),
        apiClient.get('/users').catch(() => []),
        apiClient.get('/deals').catch(() => []),
        // Chấm công là bảng lớn nhất hệ thống nên KHÔNG kéo cả bảng về đây nữa.
        // Trang Quản lý chấm công tự gọi bản phân trang của riêng nó; chỗ này chỉ
        // cần danh sách CHỜ DUYỆT để dựng huy hiệu đỏ và bảng điều khiển.
        apiClient.get('/attendance/pending').catch(() => []),
        apiClient.get('/social-posts').catch(() => []),
        apiClient.get('/field-battle').catch(() => []),
        apiClient.get('/feedbacks').catch(() => []),
        apiClient.get('/training-sessions').catch(() => []),
        apiClient.get('/training/1-on-1').catch(() => []),
        apiClient.get('/kpi-scores').catch(() => []),
        layThongKeChamCong().catch(() => undefined)
      ]);

      const sortByDateDesc = (arr) => {
        if (!Array.isArray(arr)) return arr;
        return [...arr].sort((a, b) => {
          const dateA = new Date(a.checkinTime || a.createdAt || a.time || a.date || 0).getTime();
          const dateB = new Date(b.checkinTime || b.createdAt || b.time || b.date || 0).getTime();
          return dateB - dateA;
        });
      };
      
      if (usersData?.length > 0) {
        setUsers(usersData.map(u => ({
          ...u,
          name: u.fullName,
          phone: u.phoneNumber,
          avatar: u.avatarUrl,
          deptId: u.department?.id || null
        })));
      }
      if (departmentsData !== undefined) {
        setDepartments(departmentsData.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })));
      }
      if (dealsData !== undefined) setDeals(sortByDateDesc(dealsData));
      if (attendanceData !== undefined) setAttendance(sortByDateDesc(attendanceData));
      if (postsData !== undefined) setPosts(sortByDateDesc(postsData));
      if (meetingsData !== undefined) setMeetings(sortByDateDesc(meetingsData));
      if (feedbacksData !== undefined) setFeedbacks(sortByDateDesc(feedbacksData));
      if (trainingData !== undefined) setTrainingSessions(sortByDateDesc(trainingData));
      if (oneOnOneData !== undefined) setOneOnOneTrainings(sortByDateDesc(oneOnOneData));
      if (kpiScoresData !== undefined) setKpiScores(kpiScoresData);
      if (thongKeChamCong !== undefined) setChamCongThongKe(thongKeChamCong);
    } catch (err) {
      console.error('Error fetching initial data:', err);
    }
  };

  // ── Tải lại đúng phần cần thiết ─────────────────────────────────────────
  //
  // Trước đây mọi thao tác — duyệt một bài đăng, sửa một dòng chấm công — đều
  // gọi lại fetchInitialData, tức là tải lại toàn bộ 10 nhóm dữ liệu của cả
  // công ty. Bấm duyệt một bài mà kéo theo tải lại nhân sự, phòng ban, đào tạo,
  // chốt căn... Trên máy chủ chậm thì mỗi lần bấm phải chờ vài giây.
  //
  // Nay chỉ tải lại danh sách vừa đổi, cộng thêm bảng điểm KPI khi thao tác đó
  // có cộng hoặc trừ điểm.
  const sortByDateDesc = (arr) => {
    if (!Array.isArray(arr)) return arr;
    return [...arr].sort((a, b) => {
      const dateA = new Date(a.checkinTime || a.createdAt || a.time || a.date || 0).getTime();
      const dateB = new Date(b.checkinTime || b.createdAt || b.time || b.date || 0).getTime();
      return dateB - dateA;
    });
  };

  const LOADERS = {
    departments: async () => {
      const d = await apiClient.get('/departments').catch(() => undefined);
      if (d !== undefined) setDepartments(d.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })));
    },
    users: async () => {
      const d = await apiClient.get('/users').catch(() => undefined);
      if (d?.length > 0) setUsers(d.map(u => ({
        ...u, name: u.fullName, phone: u.phoneNumber, avatar: u.avatarUrl, deptId: u.department?.id || null,
      })));
    },
    deals:      async () => { const d = await apiClient.get('/deals').catch(() => undefined);            if (d !== undefined) setDeals(sortByDateDesc(d)); },
    // Chỉ tải lại phần chờ duyệt và các ô đếm. Bảng chấm công đầy đủ do trang
    // Quản lý chấm công tự phân trang lấy về, không đi qua đây.
    attendance: async () => {
      const [cho, tk] = await Promise.all([
        apiClient.get('/attendance/pending').catch(() => undefined),
        layThongKeChamCong().catch(() => undefined),
      ]);
      if (cho !== undefined) setAttendance(sortByDateDesc(cho));
      if (tk !== undefined) setChamCongThongKe(tk);
    },
    posts:      async () => { const d = await apiClient.get('/social-posts').catch(() => undefined);     if (d !== undefined) setPosts(sortByDateDesc(d)); },
    meetings:   async () => { const d = await apiClient.get('/field-battle').catch(() => undefined);     if (d !== undefined) setMeetings(sortByDateDesc(d)); },
    feedbacks:  async () => { const d = await apiClient.get('/feedbacks').catch(() => undefined);        if (d !== undefined) setFeedbacks(sortByDateDesc(d)); },
    training:   async () => { const d = await apiClient.get('/training-sessions').catch(() => undefined); if (d !== undefined) setTrainingSessions(sortByDateDesc(d)); },
    oneOnOne:   async () => { const d = await apiClient.get('/training/1-on-1').catch(() => undefined);  if (d !== undefined) setOneOnOneTrainings(sortByDateDesc(d)); },
    kpi:        async () => { const d = await apiClient.get('/kpi-scores').catch(() => undefined);       if (d !== undefined) setKpiScores(d); },
  };

  /** Tải lại vài nhóm dữ liệu, ví dụ refresh('posts', 'kpi'). */
  const refresh = (...keys) => Promise.all(keys.filter(k => LOADERS[k]).map(k => LOADERS[k]()));



  // Helper to trigger KPI calculation updates
  const updateKpiPoints = (userId, type, points, month = '2026-05') => {
    setKpiScores(prevScores => {
      const existingRecordIndex = prevScores.findIndex(
        score => score.userId === userId && score.month === month
      );

      if (existingRecordIndex > -1) {
        const updatedScores = [...prevScores];
        const record = { ...updatedScores[existingRecordIndex] };
        
        // Add points to the specific category
        const newCategoryValue = (record[type] || 0) + points;
        record[type] = newCategoryValue;
        
        // Recalculate total
        record.total = 
          (record.attendance || 0) + 
          (record.meeting || 0) + 
          (record.post || 0) + 
          (record.deal || 0);
          
        updatedScores[existingRecordIndex] = record;
        return updatedScores;
      } else {
        // Create new record for the user and month
        const newRecord = {
          id: `kpi-${Date.now()}`,
          userId,
          month,
          attendance: 0,
          meeting: 0,
          post: 0,
          deal: 0,
          total: 0
        };
        newRecord[type] = points;
        newRecord.total = points;
        return [...prevScores, newRecord];
      }
    });
  };

  // --- Authentication ---
  // loginPublic: Dành cho SaleWeb, cho phép MỌI role đăng nhập (không ép Admin)
  const loginPublic = async (username, password) => {
    try {
      const res = await apiClient.post('/auth/login', { phoneNumber: username, password });
      luuPhien(res);
      localStorage.setItem('kpi_is_auth', 'true');

      const userRes = await apiClient.get('/auth/me').catch(() => null);
      const userProfile = userRes || { id: username, name: username, role: 'NHAN_VIEN' };

      setCurrentUser(userProfile);
      setIsAuthenticated(true);
      return userProfile; // trả về profile để SaleWebLayout quyết định redirect
    } catch (err) {
      // Fallback offline
      if (username === 'admin' && password === 'admin123') {
        const profile = { id: 'admin', name: 'Quản trị viên', role: 'ADMIN', avatar: '' };
        setCurrentUser(profile);
        setIsAuthenticated(true);
        localStorage.setItem('kpi_is_auth', 'true');
        return profile;
      }
      throw err;
    }
  };

  // login: Dành cho màn hình /admin, CHỈ cho phép ADMIN và VAN_PHONG
  const login = async (username, password) => {
    try {
      const res = await apiClient.post('/auth/login', { phoneNumber: username, password });
      luuPhien(res);
      localStorage.setItem('kpi_is_auth', 'true');

      const userRes = await apiClient.get('/auth/me').catch(() => null);
      const userProfile = userRes || { id: username, name: username, role: username === 'admin' ? 'ADMIN' : 'VAN_PHONG', avatar: '' };
      
      // Chỉ cho phép ADMIN và VAN_PHONG truy cập WebAdmin
      if (userProfile.role !== 'ADMIN' && userProfile.role !== 'VAN_PHONG') {
        apiClient.post('/auth/logout', { refreshToken: res.refreshToken }).catch(() => {});
        xoaPhien();
        throw new Error('Bạn không có quyền truy cập vào trang Quản trị này!');
      }

      setCurrentUser(userProfile);
      setIsAuthenticated(true);
      return true;
    } catch (err) {
      // Không còn "đăng nhập offline" bằng admin/admin123 hay hr/123456. Nó chỉ
      // mở được giao diện (không có token nên không đọc được dữ liệu), nhưng là
      // một cặp mật khẩu viết cứng nằm trong bản build công khai — không có lý
      // do gì để giữ. Máy chủ không trả lời thì báo đúng như vậy.
      throw err;
    }
  };

  const logout = () => {
    // Thu hồi phiên trên máy chủ (refresh token 7 ngày), không chỉ xóa ở trình duyệt
    const refreshToken = layRefreshToken();
    if (refreshToken) apiClient.post('/auth/logout', { refreshToken }).catch(() => {});
    setIsAuthenticated(false);
    setCurrentUser(null);
    xoaPhien();
  };

  // --- KPI Management ---
  const flagKpiRecord = (userId, month) => {
    setKpiScores(prev => {
      const idx = prev.findIndex(s => s.userId === userId && s.month === month);
      if (idx > -1) {
        const updated = [...prev];
        updated[idx] = { ...updated[idx], isFlagged: !updated[idx].isFlagged };
        return updated;
      }
      return prev;
    });
  };

  // --- CRUD Departments ---
  const addDepartment = async (deptData) => {
    try { 
      await apiClient.post('/departments', deptData); 
      await refresh('departments'); 
    } catch (e) { throw e; }
  };

  const updateDepartment = async (updatedDept) => {
    try { 
      await apiClient.put(`/departments/${updatedDept.id}`, updatedDept); 
      await refresh('departments'); 
    } catch (e) { throw e; }
  };

  const deleteDepartment = async (deptId) => {
    try { 
      await apiClient.delete(`/departments/${deptId}`); 
      await refresh('departments'); 
    } catch (e) { throw e; }
  };

  const assignUserToDepartment = async (userId, deptId) => {
    try { 
      await apiClient.put(`/users/${userId}`, { departmentId: deptId });
      await refresh('users', 'departments');
    } catch (e) { 
      console.error('assignUserToDepartment error:', e); throw e; 
    }
  };

  const removeUserFromDepartment = async (userId) => {
    try {
      // 0 = gỡ khỏi phòng. Gửi null thì máy chủ hiểu là "không sửa" và bỏ qua
      // (cùng quy ước với referrerId = 0 để gỡ người giới thiệu).
      await apiClient.put(`/users/${userId}`, { departmentId: 0 });
      await refresh('users', 'departments');
    } catch (e) { 
      console.error('removeUserFromDepartment error:', e); throw e; 
    }
  };

  // --- CRUD Users ---
  const addUser = async (userData) => {
    try {
      const dto = {
        fullName: userData.name,
        phoneNumber: userData.phone,
        password: userData.password,   // form đã bắt buộc nhập, không còn mặc định 123456
        role: userData.role,
        departmentId: userData.deptId,
        avatarUrl: userData.avatarUrl,
        basicSalary: userData.basicSalary || 10000000,
        referrerId: userData.referrerId ?? null,
        joinedDate: userData.joinedDate || null
      };
      await apiClient.post('/users', dto);
      await refresh('users', 'kpi'); 
    } catch (e) { throw e; }
  };

  const updateUser = async (updatedUser) => {
    try { 
      // Form Sửa nhân sự có 10 ô; trước đây hàm này gửi thiếu `phone` và
      // `allowCheckinUntil9` nên bấm Lưu báo thành công mà hai thứ đó không đổi.
      const dto = {
        fullName: updatedUser.name,
        phoneNumber: updatedUser.phone ? String(updatedUser.phone).trim() : undefined,
        role: updatedUser.role,
        status: updatedUser.status,
        departmentId: updatedUser.deptId,
        basicSalary: updatedUser.basicSalary,
        avatarUrl: updatedUser.avatarUrl,
        password: updatedUser.password,
        // 0 = gỡ người giới thiệu; bỏ trống = giữ nguyên
        referrerId: updatedUser.referrerId === null || updatedUser.referrerId === undefined
          ? undefined
          : updatedUser.referrerId,
        joinedDate: updatedUser.joinedDate || undefined,
        allowCheckinUntil9: typeof updatedUser.allowCheckinUntil9 === 'boolean'
          ? updatedUser.allowCheckinUntil9
          : undefined
      };
      await apiClient.put(`/users/${updatedUser.id}`, dto);
      await refresh('users'); 
    } catch (e) { throw e; }
  };

  // Xóa VĨNH VIỄN người đã khóa cùng toàn bộ dữ liệu — dành cho tài khoản thử
  // nghiệm gieo sẵn. Máy chủ chỉ cho xóa khi status đã INACTIVE.
  const purgeUser = async (userId) => {
    const daXoa = await apiClient.delete(`/users/${userId}/purge`);
    await refresh('users', 'kpi', 'departments');
    return daXoa;
  };

  const deleteUser = async (userId) => {
    try { 
      await apiClient.delete(`/users/${userId}`); 
      await refresh('users', 'kpi'); 
    } catch (e) { throw e; }
  };

  // --- Approvals Workflows ---
  const approveDeal = async (dealId, approvedBy) => {
    try { await apiClient.put(`/deals/${dealId}/approve`, {}); await refresh('deals', 'kpi'); } catch (e) { throw e; }
  };

  // Từ chối phải kèm lý do — nhân sự xem trong Lịch sử trên app (máy chủ chặn nếu thiếu)
  const rejectDeal = async (dealId, lyDo) => {
    try { await apiClient.put(`/deals/${dealId}/reject`, { reason: lyDo }); await refresh('deals', 'kpi'); } catch (e) { throw e; }
  };

  const deleteDeal = async (dealId) => {
    try { await apiClient.delete(`/deals/${dealId}`); await refresh('deals', 'kpi'); } catch (e) { throw e; }
  };

  const updateDeal = async (updatedDeal) => {
    try { await apiClient.put(`/deals/${updatedDeal.id}`, updatedDeal); await refresh('deals', 'kpi'); } catch (e) { throw e; }
  };

  const addDeal = async (dealData) => {
    try { await apiClient.post('/deals', dealData); await refresh('deals', 'kpi'); } catch (e) { throw e; }
  };


  // 2. Chấm Công (Attendance)
  const approveAttendance = async (attId, approvedBy) => {
    try { await apiClient.put(`/attendance/${attId}/status?status=APPROVED`); await refresh('attendance', 'kpi'); } catch (e) { throw e; }
  };

  const rejectAttendance = async (attId, lyDo) => {
    try { await apiClient.put(`/attendance/${attId}/status?status=REJECTED&reason=${encodeURIComponent(lyDo || '')}`); await refresh('attendance', 'kpi'); } catch (e) { throw e; }
  };

  const deleteAttendance = async (attId) => {
    try { await apiClient.delete(`/attendance/${attId}`); await refresh('attendance', 'kpi'); } catch (e) { throw e; }
  };

  const updateAttendance = async (updatedAtt) => {
    const lyDo = updatedAtt.status === 'REJECTED' ? `&reason=${encodeURIComponent(updatedAtt.rejectReason || '')}` : '';
    try { await apiClient.put(`/attendance/${updatedAtt.id}/status?status=${updatedAtt.status}${lyDo}`); await refresh('attendance', 'kpi'); } catch (e) { throw e; }
  };


  // 3. Bài Post (Social Posts)
  const approvePost = async (postId, approvedBy) => {
    try { await apiClient.put(`/social-posts/${postId}/approve`, {}); await refresh('posts', 'kpi'); } catch (e) { throw e; }
  };

  const rejectPost = async (postId, lyDo) => {
    try { await apiClient.put(`/social-posts/${postId}/reject`, { reason: lyDo }); await refresh('posts', 'kpi'); } catch (e) { throw e; }
  };

  const deletePost = async (postId) => {
    try { await apiClient.delete(`/social-posts/${postId}`); await refresh('posts', 'kpi'); } catch (e) { throw e; }
  };

  const updatePost = async (updatedPost) => {
    try { await apiClient.put(`/social-posts/${updatedPost.id}`, updatedPost); await refresh('posts', 'kpi'); } catch (e) { throw e; }
  };


  // 4. Thực Chiến (Meetings)
  const approveMeeting = async (meetId, approvedBy) => {
    try { await apiClient.put(`/field-battle/${meetId}/approve`, {}); await refresh('meetings', 'kpi'); } catch (e) { throw e; }
  };

  const rejectMeeting = async (meetId, lyDo) => {
    try { await apiClient.put(`/field-battle/${meetId}/reject`, { reason: lyDo }); await refresh('meetings', 'kpi'); } catch (e) { throw e; }
  };

  const deleteMeeting = async (meetId) => {
    try { await apiClient.delete(`/field-battle/${meetId}`); await refresh('meetings', 'kpi'); } catch (e) { throw e; }
  };

  const updateMeeting = async (updatedMeeting) => {
    try { await apiClient.put(`/field-battle/${updatedMeeting.id}`, updatedMeeting); await refresh('meetings', 'kpi'); } catch (e) { throw e; }
  };


  // --- Training Sessions CRUD ---
  const addTrainingSession = async (sessionData) => {
    try { await apiClient.post('/training-sessions', sessionData); await refresh('training', 'kpi'); } catch (e) { throw e; }
  };

  // Nhập bù buổi ĐÃ DIỄN RA kèm danh sách người dự, gửi một lần. Máy chủ chấm lại
  // điểm đào tạo của tuần đó cho cả công ty ở chế độ chạy nền (vài phút): người
  // dự giữ nguyên, người vắng bị thu hồi đúng số đã cộng. Bảng KPI tải lại sau.
  const nhapBuBuoiDaoTao = async (sessionData, nguoiDaDu) => {
    const buoi = await apiClient.post('/training-sessions/nhap-bu', { ...sessionData, nguoiDaDu });
    await refresh('training');
    setTimeout(() => { refresh('kpi').catch(() => {}); }, 120000);
    return buoi;
  };

  const updateTrainingSession = async (sessionId, updates) => {
    try { await apiClient.put(`/training-sessions/${sessionId}`, updates); await refresh('training', 'kpi'); } catch (e) { throw e; }
  };

  const deleteTrainingSession = async (sessionId) => {
    try { await apiClient.delete(`/training-sessions/${sessionId}`); await refresh('training', 'kpi'); } catch (e) { throw e; }
  };

  const addAttendeeToSession = async (sessionId, userId) => {
    try { await apiClient.post(`/training-sessions/${sessionId}/attendees/${userId}`); await refresh('training', 'kpi'); } catch (e) { throw e; }
  };

  const removeAttendeeFromSession = async (sessionId, userId) => {
    try { await apiClient.delete(`/training-sessions/${sessionId}/attendees/${userId}`); await refresh('training', 'kpi'); } catch (e) { throw e; }
  };

  // --- Feedback (Employee Feedback) ---
  const addFeedback = async (feedbackData) => {
    try { await apiClient.post('/feedbacks', feedbackData); await refresh('feedbacks'); } catch (e) { throw e; }
  };

  // Có ảnh thì gửi multipart (máy chủ đưa ảnh lên kho ảnh), không ảnh thì gửi JSON như cũ
  const replyToFeedback = async (fbId, replyText, resolvedBy, anh = []) => {
    if (anh.length > 0) {
      const form = new FormData();
      form.append('reply', replyText || '');
      anh.forEach(f => form.append('images', f));
      await apiClient.postForm(`/feedbacks/${fbId}/reply`, form);
    } else {
      await apiClient.put(`/feedbacks/${fbId}/reply`, { replyText });
    }
    await refresh('feedbacks');
  };

  const deleteFeedback = async (fbId) => {
    try { await apiClient.delete(`/feedbacks/${fbId}`); await refresh('feedbacks'); } catch (e) { throw e; }
  };

  const resetAllData = () => {
    localStorage.removeItem('kpi_departments');
    localStorage.removeItem('kpi_users');
    localStorage.removeItem('kpi_scores');
    localStorage.removeItem('kpi_deals');
    localStorage.removeItem('kpi_attendance');
    localStorage.removeItem('kpi_posts');
    localStorage.removeItem('kpi_meetings');
    localStorage.removeItem('kpi_feedback');
    localStorage.removeItem('kpi_feedback_v2');
    localStorage.removeItem('kpi_training_sessions');
    localStorage.removeItem('kpi_one_on_one');
    
    setDepartments([]);
    setUsers([]);
    setKpiScores([]);
    setDeals([]);
    setAttendance([]);
    setPosts([]);
    setMeetings([]);
    setFeedbacks([]);
    setTrainingSessions([]);
    setOneOnOneTrainings([]);
  };

  // "Xóa nhân sự" là xóa mềm (status → INACTIVE) để giữ lịch sử chấm công, KPI,
  // lương — nên `users` vẫn chứa người đã nghỉ. Mọi chỗ hiển thị "nhân sự hiện
  // tại" (bảng xếp hạng, đếm theo phòng, biểu đồ) phải dùng `activeUsers`;
  // chỉ trang Nhân sự (có ô lọc trạng thái) mới cần `users` đầy đủ.
  const activeUsers = users.filter(u => (u.status || 'ACTIVE') === 'ACTIVE');

  return (
    <AppContext.Provider
      value={{
        departments,
        users,
        activeUsers,
        kpiScores,
        deals,
        // Chỉ chứa bản ghi CHỜ DUYỆT — xem chú thích ở chỗ khai báo state
        attendance,
        chamCongThongKe,
        posts,
        meetings,
        feedbacks,
        trainingSessions,
        oneOnOneTrainings,
        currentUser,
        setCurrentUser,
        isAuthenticated,
        // Tải lại toàn bộ dữ liệu — dùng sau khi tạo nhân sự từ luồng ngoài trang Nhân sự
        refreshData: fetchInitialData,
        // Tải lại vài nhóm, ví dụ refresh('oneOnOne', 'kpi') sau khi duyệt một báo cáo
        refresh,
        login,
        loginPublic,
        logout,

        addDepartment,
        updateDepartment,
        deleteDepartment,
        assignUserToDepartment,
        removeUserFromDepartment,
        addUser,
        updateUser,
        deleteUser,
        purgeUser,
        approveDeal,
        rejectDeal,
        deleteDeal,
        updateDeal,
        approveAttendance,
        rejectAttendance,
        deleteAttendance,
        updateAttendance,
        approvePost,
        rejectPost,
        deletePost,
        updatePost,
        approveMeeting,
        rejectMeeting,
        deleteMeeting,
        updateMeeting,
        addTrainingSession,
        nhapBuBuoiDaoTao,
        updateTrainingSession,
        deleteTrainingSession,
        addAttendeeToSession,
        removeAttendeeFromSession,
        addFeedback,
        replyToFeedback,
        deleteFeedback,
        resetAllData,
        updateKpiPoints,
        flagKpiRecord,
        // Add new records
        addAttendance: async (record) => { try { await apiClient.post('/attendance/checkin', record); refresh('attendance', 'kpi'); } catch (e) { console.error(e); } },
        addMeeting: async (record) => { try { await apiClient.post('/field-battle/submit', record); refresh('meetings', 'kpi'); } catch (e) { console.error(e); } },
        addPost: async (record) => { try { await apiClient.post('/social-posts/submit', record); refresh('posts', 'kpi'); } catch (e) { console.error(e); } },
        addDeal: async (record) => { try { await apiClient.post('/deals/submit', record); refresh('deals', 'kpi'); } catch (e) { console.error(e); } },
      }}
    >
      {children}
    </AppContext.Provider>
  );
};
