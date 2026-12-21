import { Avatar, Button, Col, Divider, Empty, Form, Modal, Row, Select, Space, Table, Tabs, Tag, message, notification, Input } from "antd";
import type { TabsProps } from 'antd';
import { IEmploymentHistory, IResume, ISubscribers } from "@/types/backend";
import { useState, useEffect, useCallback } from 'react';
import { callAcceptResumeOffer, callCreateSubscriber, callDeclineResumeOffer, callFetchAccount, callFetchAllSkill, callFetchMyEmploymentHistory, callFetchResumeByUser, callFetchUpcomingShiftsCount, callGetSubscriberSkills, callResignBakery, callUpdateSubscriber, callUpdateProfile, callFetchProfile, callUpdatePassword } from "@/config/api";
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { CheckCircleOutlined, CloseCircleOutlined, HistoryOutlined, LogoutOutlined, MonitorOutlined, ScheduleOutlined, ShopOutlined, VideoCameraOutlined } from "@ant-design/icons";
import { SKILLS_LIST, getCompanyDetailPath, getCompanyLogoUrl, hasBakeryAccess } from "@/config/utils";
import { useAppDispatch, useAppSelector } from "@/redux/hooks";
import { setUserLoginInfo } from "@/redux/slice/accountSlide";
import { useWebSocket } from "@/context/websocket.context";
import UserShiftSchedule from "@/components/client/shift/user.shift";
import { useNavigate } from "react-router-dom";

interface IProps {
    open: boolean;
    onClose: (v: boolean) => void;
}

const UserResume = (props: any) => {
    const [listCV, setListCV] = useState<IResume[]>([]);
    const [isFetching, setIsFetching] = useState<boolean>(false);

    const { stompClient } = useWebSocket();

    const fetchResume = useCallback(async () => {
        setIsFetching(true);
        const res = await callFetchResumeByUser();
        if (res && res.data) {
            setListCV(res.data.result as IResume[])
        }
        setIsFetching(false);
    }, [])

    useEffect(() => {
        fetchResume();
    }, [fetchResume])

    const user = useAppSelector(state => state.account.user);
    const dispatch = useAppDispatch();

    useEffect(() => {
        if (!stompClient || !stompClient.connected || !user?.id) return;
        // Subscribe riêng theo userId — chỉ nhận sự kiện của chính mình
        const sub = stompClient.subscribe(`/topic/resumes/${user.id}`, async () => {
            fetchResume();
            try {
                const res = await callFetchAccount();
                if (res?.data?.user) {
                    dispatch(setUserLoginInfo(res.data.user));
                }
            } catch {
                // Silent refresh
            }
        });
        return () => sub.unsubscribe();
    }, [stompClient, user?.id, fetchResume, dispatch]);

    const refreshAccountSilently = useCallback(async () => {
        try {
            const res = await callFetchAccount();
            if (res?.data?.user) {
                dispatch(setUserLoginInfo(res.data.user));
            }
        } catch {
            // Silent refresh
        }
    }, [dispatch]);

    const handleAcceptOffer = async (record: IResume) => {
        if (!record?.id) return;
        let upcomingCount = 0;
        if (user?.company?.id) {
            try {
                const countRes = await callFetchUpcomingShiftsCount();
                upcomingCount = countRes?.data?.count ?? 0;
            } catch {
                upcomingCount = 0;
            }
        }
        const newBakery = record.companyName || 'tiệm bánh mới';
        const isSwitching = Boolean(user?.company?.id && user?.company?.name !== newBakery);

        Modal.confirm({
            title: isSwitching ? `Xác nhận chuyển sang ${newBakery}` : `Chấp nhận Offer từ ${newBakery}`,
            icon: <CheckCircleOutlined style={{ color: '#52c41a' }} />,
            content: (
                <div style={{ marginTop: 8, lineHeight: 1.6 }}>
                    {isSwitching ? (
                        <>
                            <p style={{ marginBottom: 6 }}>
                                Bạn hiện đang làm tại <strong>{user.company?.name}</strong>.
                            </p>
                            <p style={{ marginBottom: 6 }}>
                                Khi chấp nhận Offer vị trí <strong>{record.job?.name}</strong> tại <strong>{newBakery}</strong>:
                            </p>
                            <ul style={{ paddingLeft: 18, margin: 0, color: '#4b5563', fontSize: 13 }}>
                                <li>Lịch sử làm việc tại <strong>{user.company?.name}</strong> sẽ được đóng lại (lý do: Chuyển tiệm).</li>
                                <li>
                                    {upcomingCount > 0
                                        ? <><strong>{upcomingCount} ca làm sắp tới</strong> tại tiệm cũ sẽ chuyển sang <strong>CANCELLED</strong> để HR sắp xếp người thay thế.</>
                                        : <>Các ca chưa làm (nếu có) tại tiệm cũ sẽ chuyển sang <strong>CANCELLED</strong>.</>}
                                </li>
                                <li>Các ca cũ đã hoàn thành (<strong>COMPLETED</strong>) vẫn được giữ nguyên để đối soát.</li>
                                <li>Các Offer đang chờ khác (nếu có) sẽ tự động bị từ chối.</li>
                            </ul>
                        </>
                    ) : (
                        <p style={{ margin: 0 }}>
                            Bạn xác nhận chấp nhận Offer vị trí <strong>{record.job?.name}</strong> tại <strong>{newBakery}</strong>?
                        </p>
                    )}
                </div>
            ),
            okText: 'Chấp nhận Offer',
            cancelText: 'Hủy',
            onOk: async () => {
                const res = await callAcceptResumeOffer(record.id!);
                if (res?.data) {
                    const cancelled = res.data.cancelledShifts || 0;
                    message.success(
                        res.data.previousCompanyName
                            ? `Đã chuyển sang ${res.data.companyName}! (${cancelled} ca sắp tới tại ${res.data.previousCompanyName} đã chuyển sang Đã hủy)`
                            : `Chúc mừng! Bạn đã trở thành nhân viên của ${res.data.companyName}.`
                    );
                    await Promise.all([fetchResume(), refreshAccountSilently()]);
                } else {
                    notification.error({ message: 'Không thể chấp nhận Offer', description: res?.message });
                }
            }
        });
    };

    const handleDeclineOffer = (record: IResume) => {
        if (!record?.id) return;
        Modal.confirm({
            title: `Từ chối Offer từ ${record.companyName || 'tiệm bánh'}`,
            icon: <CloseCircleOutlined style={{ color: '#ff4d4f' }} />,
            content: `Bạn có chắc muốn từ chối Offer vị trí "${record.job?.name || ''}"?`,
            okText: 'Từ chối',
            okType: 'danger',
            cancelText: 'Hủy',
            onOk: async () => {
                const res = await callDeclineResumeOffer(record.id!);
                if (res?.statusCode === 200) {
                    message.success('Đã từ chối Offer.');
                    fetchResume();
                } else {
                    notification.error({ message: 'Có lỗi xảy ra', description: res?.message });
                }
            }
        });
    };

    const renderResumeStatus = (record: IResume) => {
        const status = record.status || 'PENDING';
        const colorMap: Record<string, string> = {
            PENDING: 'gold',
            REVIEWING: 'blue',
            OFFERED: 'purple',
            APPROVED: 'green',
            REJECTED: 'red',
        };
        const labelMap: Record<string, string> = {
            PENDING: 'Chờ duyệt',
            REVIEWING: 'Đang xét / PV',
            OFFERED: 'Có Offer mới',
            APPROVED: 'Đã nhận việc',
            REJECTED: 'Từ chối',
        };
        return (
            <Space direction="vertical" size={4}>
                <Tag color={colorMap[status] || 'default'} style={{ margin: 0 }}>
                    {labelMap[status] || status}
                </Tag>
                {status === 'OFFERED' && record.note && (
                    <div style={{
                        fontSize: 12,
                        color: '#5b21b6',
                        background: '#f5f3ff',
                        border: '1px solid #ddd6fe',
                        borderRadius: 6,
                        padding: '4px 8px',
                        maxWidth: 240,
                        whiteSpace: 'pre-line'
                    }}>
                        {record.note}
                    </div>
                )}
            </Space>
        );
    };

    const columns: ColumnsType<IResume> = [
        {
            title: 'STT',
            key: 'index',
            width: 50,
            align: "center",
            render: (text, record, index) => {
                return (
                    <>
                        {(index + 1)}
                    </>)
            }
        },
        {
            title: 'Tiệm bánh',
            dataIndex: "companyName",

        },
        {
            title: 'Vị trí',
            dataIndex: ["job", "name"],

        },
        {
            title: 'Trạng thái',
            dataIndex: "status",
            render: (_v, record) => renderResumeStatus(record),
        },
        {
            title: 'Ngày rải CV',
            dataIndex: "createdAt",
            render(value, record, index) {
                return (
                    <>{dayjs(record.createdAt).format('DD-MM-YYYY HH:mm:ss')}</>
                )
            },
        },
        {
            title: 'Thao tác',
            dataIndex: "",
            render(value, record, index) {
                const getFileUrl = (url?: string) => {
                    if (!url) return '#';
                    if (url.startsWith('http://') || url.startsWith('https://')) return url;
                    return `${import.meta.env.VITE_BACKEND_URL}/storage/resume/${url}`;
                };
                return (
                    <Space size={8} wrap>
                        <a
                            href={getFileUrl(record?.url)}
                            target="_blank"
                            rel="noreferrer"
                        >Xem CV</a>
                        {record?.status === 'OFFERED' && (
                            <>
                                <Button
                                    size="small"
                                    type="primary"
                                    icon={<CheckCircleOutlined />}
                                    onClick={() => handleAcceptOffer(record)}
                                >
                                    Chấp nhận
                                </Button>
                                <Button
                                    size="small"
                                    danger
                                    icon={<CloseCircleOutlined />}
                                    onClick={() => handleDeclineOffer(record)}
                                >
                                    Từ chối
                                </Button>
                            </>
                        )}
                        {record?.id && record?.status === 'REVIEWING' && (
                            <Button
                                size="small"
                                type="primary"
                                ghost
                                icon={<VideoCameraOutlined />}
                                onClick={() => window.open(`/interview/${record.id}`, '_blank')}
                            >
                                Phòng P2P
                            </Button>
                        )}
                    </Space>
                )
            },
        },
    ];

    return (
        <div style={{ overflowX: 'auto' }}>
            <Table<IResume>
                rowKey="id"
                columns={columns}
                dataSource={listCV}
                loading={isFetching}
                pagination={false}
                scroll={{ x: 600 }}
            />
        </div>
    )
}

const UserUpdateInfo = ({ onCloseModal }: { onCloseModal: (v: boolean) => void }) => {
    const user = useAppSelector(state => state.account.user);
    const dispatch = useAppDispatch();
    const navigate = useNavigate();
    const [form] = Form.useForm();
    const [isSubmit, setIsSubmit] = useState(false);
    const [histories, setHistories] = useState<IEmploymentHistory[]>([]);
    const [loadingHistory, setLoadingHistory] = useState(false);
    const [resignModalOpen, setResignModalOpen] = useState(false);
    const [resignNote, setResignNote] = useState('');
    const [resignLoading, setResignLoading] = useState(false);
    const [upcomingCount, setUpcomingCount] = useState(0);
    const hasBakery = hasBakeryAccess(user);
    const logoUrl = getCompanyLogoUrl(user?.company?.logo);

    const fetchHistory = useCallback(async () => {
        if (!user?.id) return;
        setLoadingHistory(true);
        try {
            const res = await callFetchMyEmploymentHistory();
            if (res?.data) {
                setHistories(res.data);
            }
        } finally {
            setLoadingHistory(false);
        }
    }, [user?.id]);

    useEffect(() => {
        fetchHistory();
    }, [fetchHistory, user?.company?.id]);

    const openResignModal = async () => {
        setResignNote('');
        try {
            const res = await callFetchUpcomingShiftsCount();
            setUpcomingCount(res?.data?.count ?? 0);
        } catch {
            setUpcomingCount(0);
        }
        setResignModalOpen(true);
    };

    const handleConfirmResign = async () => {
        setResignLoading(true);
        const res = await callResignBakery(resignNote);
        if (res?.data) {
            const cancelled = res.data.cancelledShifts || 0;
            message.success(
                cancelled > 0
                    ? `Đã rời ${res.data.previousCompanyName}. ${cancelled} ca sắp tới đã chuyển sang Đã hủy.`
                    : `Đã rời ${res.data.previousCompanyName}.`
            );
            setResignModalOpen(false);
            try {
                const accRes = await callFetchAccount();
                if (accRes?.data?.user) {
                    dispatch(setUserLoginInfo(accRes.data.user));
                }
            } catch {
                // Silent refresh
            }
            fetchHistory();
        } else {
            notification.error({ message: 'Không thể rời tiệm', description: res?.message });
        }
        setResignLoading(false);
    };

    useEffect(() => {
        // Fill data from Redux first (Name, Email)
        if (user?.id) {
            form.setFieldsValue({
                email: user.email,
                name: user.name,
            });
        }

        const init = async () => {
            if (user?.id) {
                const res = await callFetchProfile();
                if (res && res.data) {
                    form.setFieldsValue({
                        ...res.data,
                        email: user.email // Ensure email is consistent
                    });
                }
            }
        }
        init();
    }, [user?.id])

    const onFinish = async (values: any) => {
        const { name, age, gender, address } = values;
        setIsSubmit(true);
        const res = await callUpdateProfile({ id: user.id, name, age, gender, address, email: user.email });
        if (res && res.data) {
            message.success("Cập nhật thành công");
        } else {
            notification.error({ message: "Có lỗi xảy ra", description: res.message });
        }
        setIsSubmit(false);
    }

    return (
        <div>
            <div style={{
                marginBottom: 20,
                padding: '14px 16px',
                borderRadius: 10,
                border: user?.company?.id ? '1px solid #bfdbfe' : '1px solid #e5e7eb',
                background: user?.company?.id ? '#f0f7ff' : '#f9fafb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 12
            }}>
                <Space size={12} align="center">
                    <Avatar
                        size={44}
                        src={logoUrl || undefined}
                        icon={!logoUrl ? <ShopOutlined /> : undefined}
                        style={{
                            backgroundColor: '#fff',
                            border: '1px solid #dbeafe',
                            color: user?.company?.id ? '#1677ff' : '#9ca3af',
                            flexShrink: 0
                        }}
                    />
                    <div>
                        <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 2 }}>
                            Tiệm bánh đang làm việc
                        </div>
                        <Space size={8} wrap>
                            <span style={{ fontWeight: 700, color: '#111827', fontSize: 15 }}>
                                {user?.company?.id ? (user.company.name || 'Tiệm bánh') : 'Chưa thuộc tiệm bánh'}
                            </span>
                            {user?.company?.id ? (
                                <Tag color="green" style={{ margin: 0 }}>Đang làm việc</Tag>
                            ) : (
                                <Tag style={{ margin: 0 }}>Ứng viên tự do</Tag>
                            )}
                        </Space>
                        {!user?.company?.id && (
                            <div style={{ fontSize: 12, color: '#6b7280', marginTop: 2 }}>
                                Khi hồ sơ được duyệt nhận việc, nơi làm và lịch ca sẽ tự động hiển thị tại đây.
                            </div>
                        )}
                    </div>
                </Space>

                <Space wrap>
                    {user?.company?.id ? (
                        <>
                            <Button
                                size="small"
                                icon={<ShopOutlined />}
                                onClick={() => {
                                    onCloseModal(false);
                                    navigate(getCompanyDetailPath(user.company));
                                }}
                            >
                                Xem tiệm
                            </Button>
                            {hasBakery && (
                                <Button
                                    size="small"
                                    type="primary"
                                    icon={<ScheduleOutlined />}
                                    onClick={() => {
                                        onCloseModal(false);
                                        navigate('/my-shifts');
                                    }}
                                >
                                    Lịch ca làm
                                </Button>
                            )}
                            <Button
                                size="small"
                                danger
                                icon={<LogoutOutlined />}
                                onClick={openResignModal}
                            >
                                Rời tiệm
                            </Button>
                        </>
                    ) : (
                        <Button
                            size="small"
                            type="primary"
                            ghost
                            icon={<ShopOutlined />}
                            onClick={() => {
                                onCloseModal(false);
                                navigate('/job');
                            }}
                        >
                            Tìm việc ngành bánh
                        </Button>
                    )}
                </Space>
            </div>

            <Form onFinish={onFinish} form={form} layout="vertical">
            <Row gutter={[20, 20]} style={{ margin: 0 }}>
                <Col span={24}>
                    <Form.Item label="Email" name="email" initialValue={user?.email}>
                        <Input disabled />
                    </Form.Item>
                </Col>
                <Col span={24}>
                    <Form.Item label="Tên hiển thị" name="name" rules={[{ required: true, message: 'Vui lòng nhập tên!' }]}>
                        <Input />
                    </Form.Item>
                    {/* Note: Actually better to use Input, but Select mode tags allows typing text easily if we want, 
                        BUT standard Input is better. Let's use standard imports if available, but Input is not imported from antd yet.
                        Wait, imports at line 1 has Select, but not Input. I should add Input to imports or just use available components. 
                        Let's check imports. */}
                </Col>
                <Col span={12}>
                    <Form.Item label="Tuổi" name="age" rules={[{ required: true, message: 'Vui lòng nhập tuổi!' }]}>
                        <Input type="number" />
                    </Form.Item>
                </Col>
                <Col span={12}>
                    <Form.Item label="Giới tính" name="gender" rules={[{ required: true, message: 'Vui lòng chọn giới tính!' }]}>
                        <Select>
                            <Select.Option value="MALE">Nam</Select.Option>
                            <Select.Option value="FEMALE">Nữ</Select.Option>
                            <Select.Option value="OTHER">Khác</Select.Option>
                        </Select>
                    </Form.Item>
                </Col>
                <Col span={24}>
                    <Form.Item label="Địa chỉ" name="address" rules={[{ required: true, message: 'Vui lòng nhập địa chỉ!' }]}>
                        <Input />
                    </Form.Item>
                </Col>
                <Col span={24}>
                    <Button onClick={() => form.submit()} loading={isSubmit}>Cập nhật</Button>
                </Col>
            </Row>
        </Form>

        <Divider style={{ margin: '20px 0 14px' }} />

        <div>
            <div style={{ fontWeight: 600, fontSize: 15, color: '#111827', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                <HistoryOutlined style={{ color: '#1677ff' }} />
                Lịch sử làm việc
            </div>
            <Table<IEmploymentHistory>
                rowKey="id"
                size="small"
                loading={loadingHistory}
                pagination={false}
                dataSource={histories}
                scroll={{ x: 560 }}
                locale={{ emptyText: <Empty description="Chưa có lịch sử làm việc tại tiệm bánh nào" /> }}
                columns={[
                    {
                        title: 'Tiệm bánh',
                        key: 'company',
                        render: (_v, rec) => {
                            const img = getCompanyLogoUrl(rec.companyLogo);
                            return (
                                <Space size={8}>
                                    <Avatar
                                        size={24}
                                        src={img || undefined}
                                        icon={!img ? <ShopOutlined /> : undefined}
                                        style={{ backgroundColor: '#fff', border: '1px solid #e5e7eb', color: '#1677ff' }}
                                    />
                                    <span style={{ fontWeight: 500 }}>{rec.companyName || 'Tiệm bánh'}</span>
                                </Space>
                            );
                        }
                    },
                    {
                        title: 'Vị trí',
                        dataIndex: 'jobName',
                        render: (v) => v || '—',
                    },
                    {
                        title: 'Thời gian',
                        key: 'period',
                        render: (_v, rec) => (
                            <span>
                                {rec.startDate ? dayjs(rec.startDate).format('DD/MM/YYYY') : '—'}
                                {' → '}
                                {rec.endDate ? dayjs(rec.endDate).format('DD/MM/YYYY') : <strong>Hiện tại</strong>}
                            </span>
                        ),
                    },
                    {
                        title: 'Trạng thái',
                        key: 'status',
                        render: (_v, rec) => {
                            if (rec.status === 'ACTIVE') return <Tag color="green">Đang làm</Tag>;
                            if (rec.endReason === 'SWITCHED_COMPANY') return <Tag color="purple">Đã chuyển tiệm</Tag>;
                            if (rec.endReason === 'RESIGNED') return <Tag color="orange">Đã nghỉ việc</Tag>;
                            return <Tag>Đã kết thúc</Tag>;
                        },
                    },
                    {
                        title: 'Ghi chú',
                        dataIndex: 'note',
                        render: (v) => <span style={{ fontSize: 12, color: '#4b5563' }}>{v || '—'}</span>,
                    },
                ]}
            />
        </div>

        <Modal
            title={`Xác nhận rời ${user?.company?.name || 'tiệm bánh'}`}
            open={resignModalOpen}
            onOk={handleConfirmResign}
            onCancel={() => setResignModalOpen(false)}
            confirmLoading={resignLoading}
            okText="Xác nhận nghỉ việc"
            okType="danger"
            cancelText="Hủy"
            destroyOnClose
        >
            <div style={{ lineHeight: 1.6, marginBottom: 12 }}>
                <p style={{ marginBottom: 6 }}>
                    Khi rời <strong>{user?.company?.name}</strong>:
                </p>
                <ul style={{ paddingLeft: 18, margin: 0, color: '#4b5563', fontSize: 13 }}>
                    <li>Lịch sử làm việc tại tiệm này sẽ được đóng lại (lý do: Nghỉ việc).</li>
                    <li>
                        {upcomingCount > 0
                            ? <><strong>{upcomingCount} ca làm sắp tới</strong> sẽ chuyển sang trạng thái <strong>CANCELLED</strong> để HR xếp người thay thế.</>
                            : <>Các ca chưa làm (nếu có) sẽ chuyển sang trạng thái <strong>CANCELLED</strong>.</>}
                    </li>
                    <li>Các ca đã hoàn thành (<strong>COMPLETED</strong>) vẫn được giữ nguyên để đối soát lương.</li>
                    <li>Tài khoản sẽ chuyển về trạng thái <strong>Ứng viên tự do</strong> và ẩn mục lịch ca làm.</li>
                </ul>
            </div>
            <Input.TextArea
                rows={3}
                value={resignNote}
                onChange={(e) => setResignNote(e.target.value)}
                placeholder="Lý do nghỉ việc (không bắt buộc)..."
            />
        </Modal>
        </div>
    )
}

const UserPassword = (props: any) => {
    const user = useAppSelector(state => state.account.user);
    const [form] = Form.useForm();
    const [isSubmit, setIsSubmit] = useState(false);

    const onFinish = async (values: any) => {
        const { email, oldpass, newpass } = values;
        setIsSubmit(true);
        const res = await callUpdatePassword(user.email, oldpass, newpass);
        if (res.statusCode === 200) {
            message.success("Đổi mật khẩu thành công");
            form.resetFields();
        } else {
            notification.error({
                message: 'Có lỗi xảy ra',
                description: res.message
            });
        }
        setIsSubmit(false);
    }

    return (
        <Form onFinish={onFinish} form={form} layout="vertical">
            <Row gutter={[20, 20]} style={{ margin: 0 }}>
                <Col span={24}>
                    <Form.Item label="Email" name="email" initialValue={user?.email}>
                        <Input disabled />
                    </Form.Item>
                </Col>
                <Col span={24}>
                    {/* Text field for passwords. Since I don't have Input imported, I'll add it in first chunk */}
                    <Form.Item label="Mật khẩu cũ" name="oldpass" rules={[{ required: true, message: 'Vui lòng nhập mật khẩu cũ!' }]}>
                        <Input.Password />
                    </Form.Item>
                </Col>
                <Col span={24}>
                    <Form.Item label="Mật khẩu mới" name="newpass" rules={[{ required: true, message: 'Vui lòng nhập mật khẩu mới!' }]}>
                        <Input.Password />
                    </Form.Item>
                </Col>
                <Col span={24}>
                    <Button onClick={() => form.submit()} loading={isSubmit}>Đổi mật khẩu</Button>
                </Col>
            </Row>
        </Form>
    )
}

const JobByEmail = (props: any) => {
    const [form] = Form.useForm();
    const user = useAppSelector(state => state.account.user);
    const [optionsSkills, setOptionsSkills] = useState<{
        label: string;
        value: string;
    }[]>([]);

    const [subscriber, setSubscriber] = useState<ISubscribers | null>(null);

    useEffect(() => {
        const init = async () => {
            await fetchSkill();
            const res = await callGetSubscriberSkills();
            if (res && res.data) {
                setSubscriber(res.data);
                const d = res.data.skills;
                const arr = d.map((item: any) => {
                    return {
                        label: item.name as string,
                        value: item.id + "" as string
                    }
                });
                form.setFieldValue("skills", arr);
            }
        }
        init();
    }, [])

    const fetchSkill = async () => {
        let query = `page=1&size=100&sort=createdAt,desc`;

        const res = await callFetchAllSkill(query);
        if (res && res.data) {
            const arr = res?.data?.result?.map(item => {
                return {
                    label: item.name as string,
                    value: item.id + "" as string
                }
            }) ?? [];
            setOptionsSkills(arr);
        }
    }

    const onFinish = async (values: any) => {
        const { skills } = values;

        const arr = skills?.map((item: any) => {
            if (item?.id) return { id: item.id };
            return { id: item }
        });

        if (!subscriber?.id) {
            //create subscriber
            const data = {
                email: user.email,
                name: user.name,
                skills: arr
            }

            const res = await callCreateSubscriber(data);
            if (res.data) {
                message.success("Cập nhật thông tin thành công");
                setSubscriber(res.data);
            } else {
                notification.error({
                    message: 'Có lỗi xảy ra',
                    description: res.message
                });
            }


        } else {
            //update subscriber
            const res = await callUpdateSubscriber({
                id: subscriber?.id,
                skills: arr
            });
            if (res.data) {
                message.success("Cập nhật thông tin thành công");
                setSubscriber(res.data);
            } else {
                notification.error({
                    message: 'Có lỗi xảy ra',
                    description: res.message
                });
            }
        }


    }

    return (
        <>
            <Form
                onFinish={onFinish}
                form={form}
            >
                <Row gutter={[20, 20]} style={{ margin: 0 }}>
                    <Col span={24}>
                        <Form.Item
                            label={"Kỹ năng"}
                            name={"skills"}
                            rules={[{ required: true, message: 'Vui lòng chọn ít nhất 1 skill!' }]}

                        >
                            <Select
                                mode="multiple"
                                allowClear
                                suffixIcon={null}
                                style={{ width: '100%' }}
                                placeholder={
                                    <>
                                        <MonitorOutlined /> Tìm theo kỹ năng...
                                    </>
                                }
                                optionLabelProp="label"
                                options={optionsSkills}
                            />
                        </Form.Item>
                    </Col>
                    <Col span={24}>
                        <Button onClick={() => form.submit()}>Cập nhật</Button>
                    </Col>
                </Row>
            </Form>
        </>
    )
}

const ManageAccount = (props: IProps) => {
    const { open, onClose } = props;
    const dispatch = useAppDispatch();
    const user = useAppSelector(state => state.account.user);
    const hasBakery = hasBakeryAccess(user);
    const [activeKey, setActiveKey] = useState<string>('user-resume');

    useEffect(() => {
        if (!open) return;
        let cancelled = false;
        (async () => {
            try {
                const res = await callFetchAccount();
                if (!cancelled && res?.data?.user) {
                    dispatch(setUserLoginInfo(res.data.user));
                }
            } catch {
                // Silent refresh
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [open, dispatch]);

    useEffect(() => {
        if (activeKey === 'user-shift' && !hasBakery) {
            setActiveKey('user-resume');
        }
    }, [activeKey, hasBakery]);

    const onChange = (key: string) => {
        setActiveKey(key);
    };

    const items: TabsProps['items'] = [
        {
            key: 'user-resume',
            label: `CV của tôi`,
            children: <UserResume />,
        },
        ...(hasBakery ? [{
            key: 'user-shift',
            label: `Lịch ca làm của tôi`,
            children: <UserShiftSchedule />,
        }] : []),
        {
            key: 'email-by-skills',
            label: `Nhận Job qua Email`,
            children: <JobByEmail />,
        },
        {
            key: 'user-update-info',
            label: `Hồ sơ`,
            children: <UserUpdateInfo onCloseModal={onClose} />,
        },
        {
            key: 'user-password',
            label: `Mật khẩu`,
            children: <UserPassword />,
        },
    ];


    return (
        <>
            <Modal
                title="Quản lý tài khoản"
                open={open}
                onCancel={() => onClose(false)}
                maskClosable={false}
                footer={null}
                destroyOnClose={true}
                style={{ top: 20 }}
                styles={{
                    body: { padding: '12px 16px', overflowX: 'hidden' }
                }}
                width="min(1000px, 96vw)"
            >
                <div style={{ minHeight: 350, overflowX: 'hidden' }}>
                    <Tabs
                        activeKey={activeKey}
                        items={items}
                        onChange={onChange}
                        size="small"
                    />
                </div>
            </Modal>
        </>
    )
}

export default ManageAccount;