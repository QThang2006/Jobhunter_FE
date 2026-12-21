import UserShiftSchedule from '@/components/client/shift/user.shift';
import styles from '@/styles/client.module.scss';
import { Avatar, Breadcrumb, Button, Empty, Tag } from 'antd';
import { Link, useNavigate } from 'react-router-dom';
import { HomeOutlined, ScheduleOutlined, ShopOutlined } from '@ant-design/icons';
import { useAppSelector } from '@/redux/hooks';
import { getCompanyDetailPath, getCompanyLogoUrl, hasBakeryAccess } from '@/config/utils';

const MyShiftsPage = () => {
    const navigate = useNavigate();
    const user = useAppSelector(state => state.account.user);
    const hasBakery = hasBakeryAccess(user);
    const logoUrl = getCompanyLogoUrl(user?.company?.logo);

    return (
        <div className={styles["container"]} style={{ paddingTop: 20, paddingBottom: 36, minHeight: '75vh' }}>
            <div style={{ marginBottom: 16 }}>
                <Breadcrumb
                    items={[
                        {
                            title: <Link to="/"><HomeOutlined /> Trang chủ</Link>,
                        },
                        {
                            title: <span><ScheduleOutlined style={{ color: '#1677ff' }} /> Lịch ca làm việc của tôi</span>,
                        },
                    ]}
                />
            </div>

            <div style={{
                background: '#ffffff',
                border: '1px solid #e5e7eb',
                borderRadius: 12,
                padding: '24px 28px',
                boxShadow: '0 1px 4px rgba(0, 0, 0, 0.05)'
            }}>
                <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 12,
                    marginBottom: 16
                }}>
                    <h1 style={{
                        fontSize: 22,
                        fontWeight: 700,
                        color: '#111827',
                        margin: 0,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8
                    }}>
                        <ScheduleOutlined style={{ color: '#1677ff' }} />
                        Lịch Ca Làm Việc Nhân Viên
                    </h1>

                    {user?.company?.id && (
                        <Link
                            to={getCompanyDetailPath(user.company)}
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 8,
                                padding: '6px 12px',
                                borderRadius: 999,
                                border: '1px solid #d9e8ff',
                                background: '#f0f7ff',
                                color: '#1d4ed8',
                                fontWeight: 600,
                                fontSize: 13
                            }}
                        >
                            <Avatar
                                size={24}
                                src={logoUrl || undefined}
                                icon={!logoUrl ? <ShopOutlined /> : undefined}
                                style={{ backgroundColor: '#fff', border: '1px solid #dbeafe', color: '#1677ff' }}
                            />
                            <span>{user.company.name || 'Tiệm bánh'}</span>
                            <Tag color="green" style={{ margin: 0, fontSize: 11 }}>Đang làm việc</Tag>
                        </Link>
                    )}
                </div>

                {hasBakery ? (
                    <UserShiftSchedule />
                ) : (
                    <div style={{ padding: '40px 16px', textAlign: 'center' }}>
                        <Empty
                            description={
                                <div>
                                    <div style={{ fontWeight: 600, color: '#111827', fontSize: 15, marginBottom: 4 }}>
                                        Bạn chưa thuộc tiệm bánh nào
                                    </div>
                                    <div style={{ color: '#6b7280', fontSize: 13 }}>
                                        Lịch phân ca chỉ hiển thị sau khi bạn được một tiệm bánh duyệt nhận việc.
                                    </div>
                                </div>
                            }
                        >
                            <Button type="primary" icon={<ShopOutlined />} onClick={() => navigate('/job')}>
                                Tìm việc ngành bánh
                            </Button>
                        </Empty>
                    </div>
                )}
            </div>
        </div>
    );
};

export default MyShiftsPage;
