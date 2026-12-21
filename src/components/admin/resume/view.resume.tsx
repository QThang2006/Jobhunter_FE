import { callUpdateResumeStatus, callSendApprovalEmail } from "@/config/api";
import { IResume } from "@/types/backend";
import { Button, Descriptions, Drawer, Form, Select, message, notification, Modal, DatePicker, TimePicker, Radio, Input, Space, Tag } from "antd";
import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';
dayjs.extend(customParseFormat);

import { useState, useEffect } from 'react';
import { FileTextOutlined, VideoCameraOutlined, ShopOutlined, CopyOutlined, CalendarOutlined, CheckCircleOutlined, MessageOutlined } from '@ant-design/icons';
import { triggerOpenWebChat } from "@/components/share/web-chat-drawer";
import { useAppSelector } from "@/redux/hooks";
const { Option } = Select;

interface IProps {
    onClose: (v: boolean) => void;
    open: boolean;
    dataInit: IResume | null | any;
    setDataInit: (v: any) => void;
    reloadTable: () => void;
}

const ViewDetailResume = (props: IProps) => {
    const currentUser = useAppSelector(state => state.account.user);
    const [isSubmit, setIsSubmit] = useState<boolean>(false);
    const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
    const [isOfferModalOpen, setIsOfferModalOpen] = useState<boolean>(false);
    const [interviewForm] = Form.useForm();
    const [offerForm] = Form.useForm();
    const { onClose, open, dataInit, setDataInit, reloadTable } = props;
    const [form] = Form.useForm();
    const [interviewType, setInterviewType] = useState<'ONLINE_P2P' | 'OFFLINE'>('ONLINE_P2P');

    const handleChangeStatus = async () => {
        const status = form.getFieldValue('status');

        // Khi HR chọn "REVIEWING" (Duyệt hồ sơ mời phỏng vấn) → Mở modal xếp lịch phỏng vấn
        if (status === 'REVIEWING') {
            if (dataInit?.interviewDate && dataInit?.interviewTime) {
                const initType = dataInit?.interviewType === 'OFFLINE' ? 'OFFLINE' : 'ONLINE_P2P';
                interviewForm.setFieldsValue({
                    interviewType: initType,
                    interviewDate: dayjs(dataInit.interviewDate, 'DD/MM/YYYY'),
                    interviewTime: dayjs(dataInit.interviewTime, 'HH:mm'),
                    note: dataInit?.note || ''
                });
                setInterviewType(initType);
            } else {
                interviewForm.setFieldsValue({
                    interviewType: 'ONLINE_P2P',
                    note: ''
                });
                setInterviewType('ONLINE_P2P');
            }
            setIsModalOpen(true);
            return;
        }

        // Khi HR chọn "OFFERED" (Gửi đề nghị nhận việc / Offer) → Mở modal nhập nội dung Offer
        if (status === 'OFFERED') {
            offerForm.setFieldsValue({
                note: dataInit?.note || ''
            });
            setIsOfferModalOpen(true);
            return;
        }

        // Chặn duyệt trực tiếp APPROVED — luôn phải gửi Offer (OFFERED) để ứng viên chủ động chọn
        if (status === 'APPROVED') {
            message.warning("Vui lòng chọn OFFERED để gửi đề nghị nhận việc — ứng viên sẽ tự so sánh và chấp nhận.");
            return;
        }

        // Khi HR chọn "REJECTED" (Từ chối hồ sơ) → Xác nhận và thông báo sẽ gửi email từ chối
        if (status === 'REJECTED') {
            Modal.confirm({
                title: 'Xác Nhận Từ Chối Hồ Sơ Ứng Tuyển',
                zIndex: 1200,
                content: (
                    <div style={{ marginTop: 8 }}>
                        <p>Bạn có chắc chắn muốn từ chối hồ sơ ứng tuyển của <strong>{dataInit?.email}</strong>?</p>
                        <p style={{ margin: 0, color: '#6b7280', fontSize: 13, lineHeight: 1.5 }}>
                            Hệ thống sẽ chuyển trạng thái sang <strong>REJECTED</strong>, tự động gửi <strong>Email Thông Báo Từ Chối</strong> lịch sự đến ứng viên và gỡ bỏ hồ sơ khỏi Lịch phỏng vấn tuần.
                        </p>
                    </div>
                ),
                okText: 'Xác Nhận Từ Chối',
                okType: 'danger',
                cancelText: 'Hủy',
                okButtonProps: { style: { borderRadius: 6 } },
                cancelButtonProps: { style: { borderRadius: 6 } },
                onOk: async () => {
                    setIsSubmit(true);
                    const res = await callUpdateResumeStatus(dataInit?.id, 'REJECTED');
                    if (res.data) {
                        message.success("Đã từ chối hồ sơ và tự động gửi email thông báo đến ứng viên!");
                        setDataInit(null);
                        onClose(false);
                        reloadTable();
                    } else {
                        notification.error({
                            message: 'Có lỗi xảy ra',
                            description: res.message
                        });
                    }
                    setIsSubmit(false);
                }
            });
            return;
        }

        // Các trạng thái khác (PENDING)
        setIsSubmit(true);
        const res = await callUpdateResumeStatus(dataInit?.id, status);

        if (res.data) {
            message.success("Cập nhật trạng thái hồ sơ thành công!");
            setDataInit(null);
            onClose(false);
            reloadTable();
        } else {
            notification.error({
                message: 'Có lỗi xảy ra',
                description: res.message
            });
        }

        setIsSubmit(false);
    };

    const handleInterviewSubmit = async () => {
        try {
            const values = await interviewForm.validateFields();
            const interviewDate = dayjs(values.interviewDate).format('DD/MM/YYYY');
            const interviewTime = dayjs(values.interviewTime).format('HH:mm');
            const type = values.interviewType || 'ONLINE_P2P';
            const note = values.note || '';

            setIsModalOpen(false);
            setIsSubmit(true);

            // Gửi request lên server: Chuyển trạng thái sang REVIEWING + lưu ngày giờ, hình thức vào DB + sinh link P2P WebRTC & gửi email
            const emailRes = await callSendApprovalEmail(
                dataInit?.id,
                interviewDate,
                interviewTime,
                type,
                note
            );

            const p2pLink = emailRes?.data?.meetLink || `${window.location.origin}/interview/${dataInit?.id}`;

            if (type !== 'OFFLINE') {
                Modal.success({
                    title: 'Đã Lên Lịch Phỏng Vấn Trực Tuyến P2P (WebRTC)!',
                    zIndex: 1200,
                    width: 540,
                    content: (
                        <div style={{ marginTop: 12 }}>
                            <p>Hồ sơ đã được chuyển sang trạng thái <strong>REVIEWING (Đang phỏng vấn)</strong>. Hệ thống đã khởi tạo <strong>Phòng Phỏng Vấn P2P (WebRTC)</strong> và gửi email thư mời kèm link phòng họp đến <strong>{dataInit?.email}</strong>.</p>
                            <p style={{ margin: '8px 0' }}>
                                <strong>Thời gian phỏng vấn:</strong> {interviewTime} ngày {interviewDate}
                            </p>
                            <div style={{
                                marginTop: 14,
                                padding: '12px 14px',
                                background: '#f0f7ff',
                                borderRadius: 8,
                                border: '1px solid #bae0ff'
                            }}>
                                <div style={{ fontSize: 13, color: '#0958d9', fontWeight: 600, marginBottom: 6 }}>
                                    <VideoCameraOutlined style={{ marginRight: 6 }} />
                                    Link Phòng Phỏng Vấn P2P (WebRTC):
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                    <a href={p2pLink} target="_blank" rel="noreferrer" style={{ fontWeight: 600, color: '#1677ff', wordBreak: 'break-all', flex: 1 }}>
                                        {p2pLink}
                                    </a>
                                    <Button
                                        size="small"
                                        icon={<CopyOutlined />}
                                        onClick={() => {
                                            navigator.clipboard.writeText(p2pLink);
                                            message.success("Đã sao chép link Phòng P2P!");
                                        }}
                                    >
                                        Copy
                                    </Button>
                                </div>
                            </div>
                        </div>
                    ),
                    okText: 'Hoàn tất',
                    okButtonProps: { style: { borderRadius: 6 } }
                });
            } else {
                message.success(`✅ Đã chuyển sang phỏng vấn trực tiếp!\n📧 Thư mời thử việc tại tiệm đã được gửi đến ứng viên\n📅 Lịch hẹn: ${interviewTime} ngày ${interviewDate}`);
            }

            setDataInit(null);
            onClose(false);
            reloadTable();
            setIsSubmit(false);
        } catch (error: any) {
            console.log('Validation or Submit failed:', error);
            notification.error({
                message: 'Lỗi gửi yêu cầu',
                description: error?.response?.data?.message || error?.message || 'Không thể kết nối đến máy chủ để lên lịch phỏng vấn.'
            });
            setIsSubmit(false);
        }
    };

    useEffect(() => {
        if (dataInit) {
            form.setFieldValue("status", dataInit.status);
            if (dataInit.interviewType) {
                setInterviewType(dataInit.interviewType === 'OFFLINE' ? 'OFFLINE' : 'ONLINE_P2P');
            }
        }
        return () => form.resetFields();
    }, [dataInit]);

    const backendUrl = import.meta.env.VITE_BACKEND_URL;
    let fileName = dataInit?.url || '';
    if (fileName.startsWith('{')) {
        try {
            const parsed = JSON.parse(fileName);
            fileName = parsed?.file || '';
        } catch (e) {
            // keep raw
        }
    }
    const fileUrl = fileName 
        ? (fileName.startsWith('http://') || fileName.startsWith('https://') 
            ? fileName 
            : `${backendUrl}/storage/resume/${fileName}`)
        : '';

    const getDisplayFileName = (url: string) => {
        if (!url) return '';
        try {
            const rawName = decodeURIComponent(url.split('/').pop() || '');
            return rawName.replace(/^[0-9a-fA-F-]{36}-/, '') || rawName;
        } catch {
            return url.split('/').pop() || url;
        }
    };
    const cleanFileName = getDisplayFileName(fileName);

    return (
        <>
            <Drawer
                title={<span style={{ color: '#111827', fontWeight: 600, whiteSpace: 'nowrap' }}>Chi Tiết Đơn Ứng Tuyển</span>}
                placement="right"
                onClose={() => { onClose(false); setDataInit(null); }}
                open={open}
                width={"min(700px, 95vw)"}
                maskClosable={false}
                destroyOnClose
                extra={
                    dataInit?.status !== 'APPROVED' ? (
                        <Button loading={isSubmit} type="primary" onClick={handleChangeStatus} style={{ borderRadius: 6 }}>
                            Cập Nhật Trạng Thái
                        </Button>
                    ) : null
                }
            >
                {dataInit?.id && (
                    <div style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 8,
                        padding: '10px 12px',
                        marginBottom: 16,
                        background: '#f8fafc',
                        border: '1px solid #e5e7eb',
                        borderRadius: 8
                    }}>
                        <Button
                            icon={<VideoCameraOutlined />}
                            onClick={() => window.open(`/interview/${dataInit.id}`, '_blank')}
                            style={{ borderRadius: 6, borderColor: '#0d9488', color: '#0d9488', fontWeight: 500 }}
                        >
                            Phòng P2P (WebRTC)
                        </Button>
                        {dataInit?.user?.id && (
                            <Button
                                icon={<MessageOutlined />}
                                onClick={() => {
                                    const resolvedCompanyId = dataInit?.companyId || dataInit?.company?.id || currentUser?.company?.id;
                                    triggerOpenWebChat(
                                        {
                                            userId: Number(dataInit.user.id),
                                            companyId: resolvedCompanyId ? Number(resolvedCompanyId) : undefined,
                                            candidateId: Number(dataInit.user.id),
                                            name: dataInit.user.name || dataInit.email,
                                            email: dataInit.email,
                                            roleName: 'USER',
                                            companyName: dataInit?.companyName || currentUser?.company?.name || '',
                                            lastMessage: `Trao đổi hồ sơ: ${dataInit?.job?.name || ''}`,
                                            lastMessageAt: null,
                                            unreadCount: 0
                                        },
                                        dataInit?.job?.id
                                    );
                                }}
                                style={{ borderRadius: 6, borderColor: '#1677ff', color: '#1677ff', fontWeight: 500 }}
                            >
                                Nhắn Ứng Viên
                            </Button>
                        )}
                        {dataInit?.status === 'REVIEWING' && (
                            <Button
                                icon={<CalendarOutlined />}
                                onClick={() => {
                                    if (dataInit?.interviewDate && dataInit?.interviewTime) {
                                        const initType = dataInit?.interviewType === 'OFFLINE' ? 'OFFLINE' : 'ONLINE_P2P';
                                        interviewForm.setFieldsValue({
                                            interviewType: initType,
                                            interviewDate: dayjs(dataInit.interviewDate, 'DD/MM/YYYY'),
                                            interviewTime: dayjs(dataInit.interviewTime, 'HH:mm'),
                                            note: dataInit?.note || ''
                                        });
                                        setInterviewType(initType);
                                    }
                                    setIsModalOpen(true);
                                }}
                                style={{ borderRadius: 6 }}
                            >
                                Đổi Lịch Phỏng Vấn
                            </Button>
                        )}
                    </div>
                )}
                <Descriptions
                    title="Thông tin hồ sơ ứng tuyển"
                    bordered
                    column={2}
                    layout="vertical"
                    style={{ tableLayout: 'fixed', width: '100%' }}
                >
                    <Descriptions.Item label="Email Ứng Viên" style={{ width: '50%' }}>
                        <span style={{ wordBreak: 'break-all', fontWeight: 500 }}>{dataInit?.email}</span>
                    </Descriptions.Item>
                    <Descriptions.Item label="Số Điện Thoại Ứng Viên" style={{ width: '50%' }}>
                        {dataInit?.phone ? (
                            <span style={{ fontWeight: 600, color: '#1677ff' }}>
                                📞 <a href={`tel:${dataInit.phone}`}>{dataInit.phone}</a>
                            </span>
                        ) : (
                            <span style={{ color: '#9ca3af' }}>Chưa cung cấp</span>
                        )}
                    </Descriptions.Item>

                    <Descriptions.Item label="Trạng thái xử lý" style={{ width: '50%' }}>
                        <Form form={form}>
                            <Form.Item name={"status"} style={{ margin: 0 }}>
                                <Select
                                    style={{ width: "100%" }}
                                    defaultValue={dataInit?.status}
                                    disabled={dataInit?.status === 'APPROVED'}
                                >
                                    <Option value="PENDING">PENDING (Chờ xem xét)</Option>
                                    <Option value="REVIEWING">REVIEWING (Duyệt hồ sơ & Lên lịch phỏng vấn)</Option>
                                    <Option value="OFFERED">OFFERED (Gửi đề nghị nhận việc / Offer)</Option>
                                    {dataInit?.status === 'APPROVED' && (
                                        <Option value="APPROVED" disabled>APPROVED (Ứng viên đã chấp nhận Offer)</Option>
                                    )}
                                    <Option value="REJECTED">REJECTED (Từ chối hồ sơ)</Option>
                                </Select>
                            </Form.Item>
                        </Form>
                        {dataInit?.status === 'APPROVED' && (
                            <div style={{ fontSize: 12, color: '#16a34a', marginTop: 4 }}>
                                Ứng viên đã chấp nhận Offer & vào làm chính thức.
                            </div>
                        )}
                    </Descriptions.Item>

                    <Descriptions.Item label="Vị trí ứng tuyển" style={{ width: '50%' }}>
                        <strong style={{ color: '#111827' }}>{dataInit?.job?.name}</strong>
                    </Descriptions.Item>

                    <Descriptions.Item label="Tiệm bánh / Chi nhánh" style={{ width: '50%' }}>
                        <Space direction="vertical" size={4}>
                            <span>{dataInit?.companyName || dataInit?.company?.name || 'Tiệm Bánh'}</span>
                            {dataInit?.candidateCompanyName && (
                                <Tag color="purple" style={{ margin: 0 }}>
                                    Ứng viên đang làm tại: {dataInit.candidateCompanyName}
                                </Tag>
                            )}
                        </Space>
                    </Descriptions.Item>

                    <Descriptions.Item label="Ngày nộp hồ sơ" style={{ width: '50%' }}>
                        {dataInit && dataInit.createdAt ? dayjs(dataInit.createdAt).format('DD/MM/YYYY HH:mm') : ""}
                    </Descriptions.Item>

                    <Descriptions.Item label="Hình thức hồ sơ" style={{ width: '50%' }}>
                        <Tag color="blue">File CV Đính Kèm</Tag>
                    </Descriptions.Item>

                    <Descriptions.Item label="File CV Đính Kèm" span={2}>
                        {fileUrl ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                                <a href={fileUrl} target="_blank" rel="noopener noreferrer">
                                    <Button
                                        icon={<FileTextOutlined />}
                                        type="primary"
                                        style={{
                                            borderRadius: 6,
                                            fontWeight: 500
                                        }}
                                    >
                                        Xem / Tải File CV
                                    </Button>
                                </a>
                                {cleanFileName && (
                                    <span
                                        style={{
                                            color: '#374151',
                                            fontSize: 13,
                                            background: '#f3f4f6',
                                            padding: '4px 10px',
                                            borderRadius: 4,
                                            border: '1px solid #e5e7eb',
                                            wordBreak: 'break-all',
                                            maxWidth: '100%'
                                        }}
                                    >
                                        📄 {cleanFileName}
                                    </span>
                                )}
                            </div>
                        ) : (
                            <span style={{ color: '#999' }}>Không đính kèm file</span>
                        )}
                    </Descriptions.Item>

                    {dataInit?.message && (
                        <Descriptions.Item label="Lời nhắn / Giới thiệu từ ứng viên" span={2}>
                            <div style={{
                                color: '#1e293b',
                                background: '#f8fafc',
                                padding: '10px 14px',
                                borderRadius: 6,
                                border: '1px solid #e2e8f0',
                                lineHeight: 1.6,
                                whiteSpace: 'pre-line'
                            }}>
                                💬 {dataInit.message}
                            </div>
                        </Descriptions.Item>
                    )}

                    {/* Hiển thị chi tiết thông tin phỏng vấn nếu đã có lịch hẹn */}
                    {dataInit?.interviewDate && (
                        <>
                            <Descriptions.Item label="Lịch hẹn phỏng vấn">
                                <span style={{ fontSize: 13, padding: '4px 10px', background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 4, fontWeight: 500, color: '#111827', display: 'inline-block' }}>
                                    🕒 {dataInit.interviewTime} ngày {dataInit.interviewDate}
                                </span>
                            </Descriptions.Item>

                            <Descriptions.Item label="Hình thức phỏng vấn">
                                {dataInit?.interviewType === 'OFFLINE' ? (
                                    <Tag
                                        icon={<ShopOutlined style={{ color: '#4b5563' }} />}
                                        style={{ fontSize: 13, padding: '4px 10px', background: '#f9fafb', border: '1px solid #e5e7eb', color: '#374151', borderRadius: 4 }}
                                    >
                                        Trực tiếp tại tiệm bánh
                                    </Tag>
                                ) : (
                                    <Tag
                                        icon={<VideoCameraOutlined style={{ color: '#1677ff' }} />}
                                        style={{ fontSize: 13, padding: '4px 10px', background: '#f0f5ff', border: '1px solid #d6e4ff', color: '#0958d9', borderRadius: 4 }}
                                    >
                                        Online P2P (WebRTC)
                                    </Tag>
                                )}
                            </Descriptions.Item>

                            {dataInit?.interviewType !== 'OFFLINE' && dataInit?.id && (
                                <Descriptions.Item label="Phòng Phỏng Vấn Trực Tuyến P2P (WebRTC)" span={2}>
                                    <Space wrap align="center">
                                        <Button
                                            type="primary"
                                            icon={<VideoCameraOutlined />}
                                            size="small"
                                            style={{ borderRadius: 6 }}
                                            onClick={() => window.open(`/interview/${dataInit.id}`, '_blank')}
                                        >
                                            Tham Gia Phòng P2P
                                        </Button>
                                        <Button
                                            size="small"
                                            icon={<CopyOutlined />}
                                            onClick={() => {
                                                const roomLink = `${window.location.origin}/interview/${dataInit.id}`;
                                                navigator.clipboard.writeText(roomLink);
                                                message.success("Đã sao chép link Phòng P2P!");
                                            }}
                                            style={{ borderRadius: 6 }}
                                        >
                                            Copy Link
                                        </Button>
                                        <span style={{ color: '#1677ff', fontSize: 13, wordBreak: 'break-all' }}>
                                            {`${window.location.origin}/interview/${dataInit.id}`}
                                        </span>
                                    </Space>
                                </Descriptions.Item>
                            )}

                            {dataInit?.note && (
                                <Descriptions.Item label="Ghi chú phỏng vấn" span={2}>
                                    <div style={{ color: '#4b5563', background: '#f9fafb', padding: '8px 12px', borderRadius: 6, border: '1px solid #e5e7eb' }}>
                                        {dataInit.note}
                                    </div>
                                </Descriptions.Item>
                            )}
                        </>
                    )}
                    {dataInit?.status === 'OFFERED' && dataInit?.note && (
                        <Descriptions.Item label="Nội dung Offer đã gửi" span={2}>
                            <div style={{
                                color: '#5b21b6',
                                background: '#f5f3ff',
                                padding: '10px 14px',
                                borderRadius: 6,
                                border: '1px solid #ddd6fe',
                                whiteSpace: 'pre-line'
                            }}>
                                {dataInit.note}
                            </div>
                        </Descriptions.Item>
                    )}
                </Descriptions>
            </Drawer>

            {/* Modal gửi đề nghị nhận việc (OFFERED) */}
            <Modal
                title={<span style={{ color: '#111827', fontWeight: 600 }}>Gửi Đề Nghị Nhận Việc (Offer)</span>}
                open={isOfferModalOpen}
                zIndex={1200}
                confirmLoading={isSubmit}
                onOk={async () => {
                    const values = await offerForm.validateFields();
                    setIsSubmit(true);
                    const res = await callUpdateResumeStatus(dataInit?.id, 'OFFERED', { note: values.note });
                    if (res?.data) {
                        message.success("Đã gửi Offer tới ứng viên! Ứng viên có thể chấp nhận hoặc từ chối trong mục CV của tôi.");
                        setIsOfferModalOpen(false);
                        offerForm.resetFields();
                        setDataInit(null);
                        onClose(false);
                        reloadTable();
                    } else {
                        notification.error({
                            message: 'Có lỗi xảy ra',
                            description: res?.message
                        });
                    }
                    setIsSubmit(false);
                }}
                onCancel={() => {
                    setIsOfferModalOpen(false);
                    offerForm.resetFields();
                }}
                okText="Gửi Offer"
                cancelText="Hủy"
                width={520}
                destroyOnClose
            >
                {dataInit?.candidateCompanyName && (
                    <div style={{
                        marginBottom: 12,
                        padding: '8px 12px',
                        borderRadius: 6,
                        background: '#f5f3ff',
                        border: '1px solid #ddd6fe',
                        fontSize: 13,
                        color: '#5b21b6'
                    }}>
                        Ứng viên hiện đang làm tại <strong>{dataInit.candidateCompanyName}</strong>. Sau khi ứng viên chấp nhận Offer này, hệ thống sẽ tự động kết thúc lịch sử tiệm cũ, hủy các ca chưa làm và chuyển nhân sự về tiệm của bạn.
                    </div>
                )}
                <Form form={offerForm} layout="vertical">
                    <Form.Item
                        label="Thông tin Offer (mức lương, ngày bắt đầu dự kiến, lời nhắn...)"
                        name="note"
                        rules={[{ required: true, message: 'Vui lòng nhập nội dung Offer gửi ứng viên!' }]}
                    >
                        <Input.TextArea
                            rows={4}
                            placeholder="Ví dụ: Mức lương 15 triệu/tháng + phụ cấp ca sáng. Dự kiến bắt đầu ngày 01/01/2027..."
                        />
                    </Form.Item>
                </Form>
            </Modal>

            {/* Modal xếp lịch phỏng vấn (Online P2P WebRTC hoặc Trực tiếp tại tiệm) */}
            <Modal
                title={<span style={{ color: '#111827', fontWeight: 600 }}>Duyệt Hồ Sơ & Lên Lịch Phỏng Vấn</span>}
                open={isModalOpen}
                zIndex={1200}
                onOk={handleInterviewSubmit}
                onCancel={() => {
                    setIsModalOpen(false);
                    interviewForm.resetFields();
                }}
                okText="Xác Nhận & Gửi Thư Mời"
                cancelText="Hủy"
                okButtonProps={{ style: { borderRadius: 6 } }}
                cancelButtonProps={{ style: { borderRadius: 6 } }}
                width={540}
                destroyOnClose
            >
                <Form
                    form={interviewForm}
                    layout="vertical"
                    initialValues={{
                        interviewType: 'ONLINE_P2P'
                    }}
                    style={{ marginTop: 15 }}
                >
                    <Form.Item
                        label={<span style={{ fontWeight: 500 }}>Hình Thức Phỏng Vấn</span>}
                        name="interviewType"
                        rules={[{ required: true }]}
                    >
                        <Radio.Group
                            buttonStyle="solid"
                            style={{ width: '100%', display: 'flex' }}
                            onChange={(e) => setInterviewType(e.target.value)}
                        >
                            <Radio.Button value="ONLINE_P2P" style={{ flex: 1, textAlign: 'center' }}>
                                <VideoCameraOutlined style={{ marginRight: 6 }} />
                                Online P2P (WebRTC)
                            </Radio.Button>
                            <Radio.Button value="OFFLINE" style={{ flex: 1, textAlign: 'center' }}>
                                <ShopOutlined style={{ marginRight: 6 }} />
                                Trực tiếp tại tiệm
                            </Radio.Button>
                        </Radio.Group>
                    </Form.Item>

                    {interviewType === 'ONLINE_P2P' ? (
                        <div style={{
                            padding: '12px 16px',
                            background: '#f0f7ff',
                            borderRadius: '8px',
                            border: '1px solid #bae0ff',
                            marginBottom: 16
                        }}>
                            <p style={{ margin: 0, fontSize: '13px', color: '#0958d9', lineHeight: 1.5 }}>
                                🎥 <strong>Phỏng vấn P2P nội bộ (WebRTC):</strong> Hệ thống chuyển hồ sơ sang <strong>REVIEWING</strong>, tự động khởi tạo <strong>Phòng Phỏng Vấn Video & Truyền Tệp P2P</strong> ngay trên BakeJobs và gửi email thư mời kèm link phòng họp đến <strong>{dataInit?.email}</strong>.
                            </p>
                        </div>
                    ) : (
                        <div style={{
                            padding: '12px 16px',
                            background: '#f9fafb',
                            borderRadius: '8px',
                            border: '1px solid #e5e7eb',
                            marginBottom: 16
                        }}>
                            <p style={{ margin: 0, fontSize: '13px', color: '#4b5563', lineHeight: 1.5 }}>
                                💡 <strong>Thử việc trực tiếp:</strong> Hệ thống sẽ chuyển hồ sơ sang <strong>REVIEWING</strong> và gửi email thư mời ứng viên đến địa chỉ tiệm bánh kèm dặn dò tác phong bếp (tạp dề, giày chống trượt).
                            </p>
                        </div>
                    )}

                    <Form.Item
                        label={<span style={{ fontWeight: 500 }}>Ngày hẹn phỏng vấn / thử việc</span>}
                        name="interviewDate"
                        rules={[{ required: true, message: 'Vui lòng chọn ngày phỏng vấn!' }]}
                    >
                        <DatePicker
                            style={{ width: '100%', borderRadius: 6 }}
                            format="DD/MM/YYYY"
                            placeholder="Chọn ngày phỏng vấn"
                            disabledDate={(current) => current && current < dayjs().startOf('day')}
                        />
                    </Form.Item>

                    <Form.Item
                        label={<span style={{ fontWeight: 500 }}>Giờ hẹn</span>}
                        name="interviewTime"
                        rules={[{ required: true, message: 'Vui lòng chọn giờ hẹn!' }]}
                    >
                        <TimePicker
                            style={{ width: '100%', borderRadius: 6 }}
                            format="HH:mm"
                            placeholder="Chọn giờ (VD: 09:00)"
                            minuteStep={15}
                        />
                    </Form.Item>

                    <Form.Item
                        label={<span style={{ fontWeight: 500 }}>Ghi chú thêm cho ứng viên</span>}
                        name="note"
                    >
                        <Input.TextArea
                            rows={2}
                            placeholder="VD: Chuẩn bị portfolio hoặc trao đổi thêm về kỹ năng làm bánh..."
                            style={{ borderRadius: 6 }}
                        />
                    </Form.Item>
                </Form>
            </Modal>
        </>
    );
};

export default ViewDetailResume;
