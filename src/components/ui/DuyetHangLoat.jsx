import { useMemo, useRef, useState } from 'react';
import { Button, Modal, Progress, message } from 'antd';
import { CheckCircleOutlined, DeleteOutlined } from '@ant-design/icons';
import { chayLanLuot } from '../../utils/duyetHangLoat';

/**
 * Tick chọn nhiều mục đang chờ duyệt rồi duyệt một lần.
 *
 * 18/11/2026 đang tồn ~1.200 bài đăng, thực chiến, đào tạo 1-1 chờ duyệt (phần
 * lớn quá 7 ngày) vì mỗi mục phải bấm duyệt riêng. Điểm chỉ cộng khi duyệt nên
 * nhân sự thấy KPI thấp hơn thực tế.
 *
 * Duyệt hàng loạt gọi lại đúng API duyệt từng mục — cộng điểm vào đúng tuần đã
 * nộp, báo cho nhân sự, y như bấm duyệt tay — vài mục một lúc, có tiến độ, dừng
 * được, xong mới tải lại danh sách một lần.
 *
 * @param {object} p
 * @param {Array}  p.rows          các dòng đang hiện (đã qua bộ lọc)
 * @param {string} p.tenMuc        "bài đăng", "báo cáo thực chiến"...
 * @param {(id) => Promise} p.duyetMot   gọi API duyệt một mục
 * @param {() => Promise}   p.taiLai     tải lại danh sách + KPI khi xong
 * @param {(row) => string|null} [p.lyDoKhongChon]  có lý do thì không cho tick (vd. nộp trùng)
 * @param {(id) => Promise} [p.xoaMot]  có thì tick được cả mục đã duyệt / từ chối để XÓA hàng
 *                                 loạt (mục đã duyệt bị xóa thì máy chủ thu hồi điểm)
 * @param {string} [p.phamVi]      chữ sau nút "Chọn cả N mục chờ duyệt …" — bảng chia trang ở
 *                                 máy chủ (chấm công) chỉ chọn được trong trang đang xem
 * @returns {{ rowSelection: object, thanh: React.ReactNode, dangChay: boolean }}
 */
export function useDuyetHangLoat({ rows, tenMuc, duyetMot, xoaMot, taiLai, lyDoKhongChon, phamVi = 'đang lọc' }) {
  const [daChon, setChon] = useState([]);
  const [chay, setChay] = useState(null); // { xong, tong, viec } khi đang duyệt / xóa
  const dungRef = useRef(false);

  const choDuyet = rows.filter((r) => r.status === 'PENDING');
  const duocChon = choDuyet.filter((r) => !lyDoKhongChon?.(r));
  const soKhongChon = choDuyet.length - duocChon.length;
  // Chỉ dựng lại tập mã khi danh sách mục chọn được thật sự đổi (bảng lọc lại mỗi lần vẽ)
  const khoaDuocChon = duocChon.map((r) => r.id).join(',');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const idDuocChon = useMemo(() => new Set(duocChon.map((r) => r.id)), [khoaDuocChon]);

  // Có xóa hàng loạt thì dòng nào cũng tick được; không thì chỉ mục chờ duyệt
  const khoaTatCa = rows.map((r) => r.id).join(',');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const idTickDuoc = useMemo(() => (xoaMot ? new Set(rows.map((r) => r.id)) : idDuocChon), [xoaMot ? khoaTatCa : khoaDuocChon]);

  // Đổi bộ lọc / vừa xử lý xong: chỉ tính những mục còn chọn được
  const chon = daChon.filter((id) => idTickDuoc.has(id));
  const chonDuyet = chon.filter((id) => idDuocChon.has(id));

  const rowSelection = {
    selectedRowKeys: chon,
    onChange: (keys) => setChon(keys.filter((id) => idTickDuoc.has(id))),
    getCheckboxProps: (r) => ({
      disabled: !!chay || !idTickDuoc.has(r.id),
      title: xoaMot ? undefined : (r.status !== 'PENDING' ? 'Đã xử lý' : (lyDoKhongChon?.(r) || undefined)),
    }),
    columnWidth: 40,
  };

  const chayViec = async (ids, viec) => {
    const laXoa = viec === 'xoa';
    const dongTu = laXoa ? 'xóa' : 'duyệt';
    dungRef.current = false;
    setChay({ xong: 0, tong: ids.length, viec });
    // Mỗi người nộp chỉ một mục đang duyệt tại một lúc — xem chayLanLuot
    const nguoiNop = new Map(rows.map((r) => [r.id, r.userId ?? r.user?.id ?? r.id]));
    const kq = await chayLanLuot(ids, laXoa ? xoaMot : duyetMot, {
      song: 3,
      khoa: (id) => nguoiNop.get(id) ?? id,
      onTienDo: (xong, tong) => setChay({ xong, tong, viec }),
      dung: () => dungRef.current,
    });
    try { await taiLai(); } catch { /* danh sách tự tải lại lần sau */ }
    setChay(null);
    setChon((c) => c.filter((id) => !kq.duoc.includes(id)));

    if (kq.loi.length === 0 && kq.boQua.length === 0) {
      message.success(laXoa
        ? `Đã xóa ${kq.duoc.length} ${tenMuc}.`
        : `Đã duyệt ${kq.duoc.length} ${tenMuc}. Điểm đã cộng vào đúng tuần nộp.`);
      return;
    }
    Modal.warning({
      title: `Đã ${dongTu} ${kq.duoc.length}/${ids.length} ${tenMuc}`,
      width: 520,
      content: (
        <div style={{ lineHeight: 1.6 }}>
          {kq.boQua.length > 0 && <p>Đã dừng: <b>{kq.boQua.length}</b> mục chưa {dongTu}, vẫn đang được chọn.</p>}
          {kq.loi.length > 0 && (
            <>
              <p><b>{kq.loi.length}</b> mục không {dongTu} được{laXoa ? '' : ' (vẫn ở Chờ duyệt)'}:</p>
              <ul style={{ paddingLeft: 18, margin: 0 }}>
                {kq.loi.slice(0, 8).map((l) => <li key={l.id}>#{l.id}: {l.message}</li>)}
                {kq.loi.length > 8 && <li>… và {kq.loi.length - 8} mục khác</li>}
              </ul>
            </>
          )}
        </div>
      ),
    });
  };

  const batDau = () => {
    const ids = chonDuyet;
    if (!ids.length) return;
    Modal.confirm({
      title: `Duyệt ${ids.length} ${tenMuc}?`,
      width: 480,
      content: 'Mỗi mục được cộng điểm vào đúng tuần đã nộp và nhân sự nhận thông báo, như khi duyệt từng mục. '
        + 'Đang chạy vẫn bấm Dừng được.',
      okText: `Duyệt ${ids.length} mục`,
      cancelText: 'Xem lại',
      onOk: () => { chayViec(ids, 'duyet'); },
    });
  };

  const batDauXoa = () => {
    const ids = [...chon];
    if (!ids.length) return;
    const daDuyet = rows.filter((r) => r.status === 'APPROVED' && ids.includes(r.id)).length;
    Modal.confirm({
      title: `Xóa hẳn ${ids.length} ${tenMuc}?`,
      width: 480,
      content: (
        <div style={{ lineHeight: 1.6 }}>
          {daDuyet > 0 && <p style={{ margin: '0 0 6px' }}>Trong đó <b>{daDuyet}</b> mục đã duyệt — xóa sẽ <b>thu hồi điểm</b> đã cộng.</p>}
          <p style={{ margin: 0 }}>Không khôi phục được. Đang chạy vẫn bấm Dừng được.</p>
        </div>
      ),
      okText: `Xóa ${ids.length} mục`,
      okButtonProps: { danger: true },
      cancelText: 'Xem lại',
      onOk: () => { chayViec(ids, 'xoa'); },
    });
  };

  const anThanh = xoaMot ? (rows.length === 0 && !chay) : (choDuyet.length === 0 && !chay);
  const thanh = anThanh ? null : (
    <div className="no-row-click" style={{
      display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 20px',
      borderBottom: '1px solid var(--border-color)', background: chon.length || chay ? 'rgba(15, 44, 89, 0.04)' : 'transparent',
    }}>
      {chay ? (
        <>
          <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>Đang {chay.viec === 'xoa' ? 'xóa' : 'duyệt'} {chay.xong}/{chay.tong}…</span>
          <Progress percent={Math.round((chay.xong * 100) / Math.max(chay.tong, 1))} size="small" style={{ width: 220, margin: 0 }} />
          <Button size="small" onClick={() => { dungRef.current = true; }}>Dừng</Button>
        </>
      ) : (
        <>
          <span style={{ color: 'var(--text-secondary)', fontSize: 13 }}>
            {chon.length
              ? <>Đã chọn <b style={{ color: 'var(--text-primary)' }}>{chon.length}</b> mục</>
              : (xoaMot ? 'Tick ô đầu dòng để chọn nhiều mục duyệt hoặc xóa' : 'Tick ô đầu dòng để chọn nhiều mục chờ duyệt')}
            {xoaMot && chon.length > 0 && chonDuyet.length < chon.length && ` · ${chonDuyet.length} mục chờ duyệt`}
            {soKhongChon > 0 && ` · ${soKhongChon} mục nộp trùng không chọn được, xử lý riêng`}
          </span>
          {duocChon.some((r) => !chon.includes(r.id)) && (
            <Button size="small" onClick={() => setChon((c) => [...new Set([...c, ...duocChon.map((r) => r.id)])])}>
              Chọn cả {duocChon.length} mục chờ duyệt {phamVi}
            </Button>
          )}
          {chon.length > 0 && <Button size="small" onClick={() => setChon([])}>Bỏ chọn</Button>}
          <Button type="primary" size="small" icon={<CheckCircleOutlined />} disabled={!chonDuyet.length} onClick={batDau}
            style={chonDuyet.length ? { backgroundColor: 'var(--primary-color)', borderColor: 'var(--primary-color)' } : undefined}>
            Duyệt {chonDuyet.length || ''} mục{xoaMot ? ' chờ duyệt' : ''} đã chọn
          </Button>
          {xoaMot && (
            <Button danger size="small" icon={<DeleteOutlined />} disabled={!chon.length} onClick={batDauXoa}>
              Xóa {chon.length || ''} mục đã chọn
            </Button>
          )}
        </>
      )}
    </div>
  );

  return { rowSelection, thanh, dangChay: !!chay };
}
