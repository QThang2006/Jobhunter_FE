import { useCallback, useEffect, useRef, useState } from 'react';
import { Avatar, Badge, Button, Drawer, Empty, Input, List, Space, Tag, Tooltip, Typography, message } from 'antd';
import { MessageOutlined, SendOutlined, ShopOutlined, UserOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import {
    callFetchWebChatContacts,
    callFetchWebChatMessages,
    callFetchWebChatThread,
    callFetchWebChatUnreadCount,
    callMarkWebChatRead,
    callMarkWebChatThreadRead,
    callSendWebChatMessage
} from '@/config/api';
import { IWebChatContact, IWebChatMessage } from '@/types/backend';
import { useAppSelector } from '@/redux/hooks';
import { useWebSocket } from '@/context/websocket.context';

const { Text } = Typography;

export const OPEN_WEB_CHAT_EVENT = 'jobcake:open-web-chat';
const UNREAD_COUNT_SYNC_EVENT = 'jobcake:web-chat-unread-sync';

let cachedUnreadCount = 0;

const publishUnreadCount = (count: number) => {
    cachedUnreadCount = Math.max(0, count);
    window.dispatchEvent(new CustomEvent<number>(UNREAD_COUNT_SYNC_EVENT, { detail: cachedUnreadCount }));
};

const getThreadKey = (item?: { companyId?: number; candidateId?: number; userId?: number } | null): string => {
    if (!item) return '';
    if (item.companyId && item.candidateId) return `${item.companyId}:${item.candidateId}`;
    return `legacy:${item.userId ?? ''}`;
};

export const triggerOpenWebChat = (contact?: IWebChatContact, jobId?: number | string, jobName?: string) => {
    window.dispatchEvent(new CustomEvent(OPEN_WEB_CHAT_EVENT, {
        detail: { contact, jobId, jobName }
    }));
};

const WebChatWidget = () => {
    const isAuthenticated = useAppSelector(state => state.account.isAuthenticated);
    const [unread, setUnread] = useState<number>(cachedUnreadCount);

    useEffect(() => {
        setUnread(cachedUnreadCount);
        const onSync = (e: Event) => {
            const custom = e as CustomEvent<number>;
            setUnread(custom.detail ?? 0);
        };
        window.addEventListener(UNREAD_COUNT_SYNC_EVENT, onSync);
        return () => window.removeEventListener(UNREAD_COUNT_SYNC_EVENT, onSync);
    }, []);

    if (!isAuthenticated) return null;

    return (
        <Tooltip title="Tin nhắn hộp thư tuyển dụng (WebSocket STOMP)">
            <Badge count={unread} size="small" offset={[-2, 2]}>
                <Button
                    type="text"
                    shape="circle"
                    icon={<MessageOutlined style={{ fontSize: 18, color: '#1677ff' }} />}
                    onClick={() => triggerOpenWebChat()}
                />
            </Badge>
        </Tooltip>
    );
};

export const WebChatDrawerHost = () => {
    const isAuthenticated = useAppSelector(state => state.account.isAuthenticated);
    const currentUser = useAppSelector(state => state.account.user);
    const { stompClient } = useWebSocket();

    const isStaffView = Boolean(
        currentUser?.role?.name && currentUser.role.name.toUpperCase() !== 'USER' && currentUser?.company?.id
    );

    const [open, setOpen] = useState<boolean>(false);
    const [contacts, setContacts] = useState<IWebChatContact[]>([]);
    const [selectedContact, setSelectedContact] = useState<IWebChatContact | null>(null);
    const [messages, setMessages] = useState<IWebChatMessage[]>([]);
    const [inputValue, setInputValue] = useState<string>('');
    const [contextJobId, setContextJobId] = useState<number | string | undefined>(undefined);
    const [sending, setSending] = useState<boolean>(false);

    const messagesEndRef = useRef<HTMLDivElement>(null);
    const openRef = useRef<boolean>(open);
    const selectedContactRef = useRef<IWebChatContact | null>(selectedContact);

    useEffect(() => {
        openRef.current = open;
    }, [open]);

    useEffect(() => {
        selectedContactRef.current = selectedContact;
    }, [selectedContact]);

    useEffect(() => {
        setOpen(false);
        setContacts([]);
        setSelectedContact(null);
        setMessages([]);
        setInputValue('');
        setContextJobId(undefined);
        publishUnreadCount(0);
    }, [isAuthenticated, currentUser?.id]);

    const loadUnread = useCallback(async () => {
        if (!isAuthenticated) {
            publishUnreadCount(0);
            return;
        }
        try {
            const res = await callFetchWebChatUnreadCount();
            if (res?.data !== undefined) {
                publishUnreadCount(res.data.unreadCount || 0);
            }
        } catch {
            // silent
        }
    }, [isAuthenticated]);

    const loadContacts = useCallback(async () => {
        if (!isAuthenticated) return;
        try {
            const res = await callFetchWebChatContacts();
            if (res?.data) {
                const serverContacts = res.data;
                const currentTarget = selectedContactRef.current;
                const currentKey = getThreadKey(currentTarget);
                if (currentTarget && !serverContacts.some(c => getThreadKey(c) === currentKey)) {
                    setContacts([currentTarget, ...serverContacts]);
                } else {
                    setContacts(serverContacts);
                }
            }
        } catch {
            // silent
        }
    }, [isAuthenticated]);

    const loadConversation = useCallback(async (target: IWebChatContact) => {
        if (!isAuthenticated) return;
        try {
            const res = target.companyId && target.candidateId
                ? await callFetchWebChatThread(target.companyId, target.candidateId)
                : await callFetchWebChatMessages(target.userId);
            if (res?.data) {
                setMessages(res.data);
                loadUnread();
                loadContacts();
            }
        } catch (err: any) {
            if (err?.response?.status === 403) {
                message.warning('Bạn không còn quyền truy cập hộp thư này.');
                setSelectedContact(null);
                selectedContactRef.current = null;
                setMessages([]);
                loadContacts();
                loadUnread();
            }
        }
    }, [isAuthenticated, loadUnread, loadContacts]);

    useEffect(() => {
        if (isAuthenticated && currentUser?.id) {
            loadUnread();
        }
    }, [isAuthenticated, currentUser?.id, loadUnread]);

    useEffect(() => {
        if (open) {
            loadContacts();
        }
    }, [open, loadContacts]);

    const selectedKey = getThreadKey(selectedContact);
    useEffect(() => {
        if (selectedContact && open) {
            loadConversation(selectedContact);
        }
    }, [selectedKey, open, loadConversation]);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages]);

    useEffect(() => {
        const handler = (e: Event) => {
            const custom = e as CustomEvent<{ contact?: IWebChatContact; jobId?: number | string; jobName?: string }>;
            setOpen(true);
            if (custom.detail?.contact) {
                const target = custom.detail.contact;
                const key = getThreadKey(target);
                selectedContactRef.current = target;
                setSelectedContact(target);
                setContextJobId(custom.detail.jobId);
                setContacts(prev => prev.some(c => getThreadKey(c) === key) ? prev : [target, ...prev]);
                if (custom.detail.jobName) {
                    setInputValue(prev => prev || `Chào tiệm bánh, mình muốn hỏi thêm về vị trí "${custom.detail.jobName}" ạ!`);
                }
            }
        };
        window.addEventListener(OPEN_WEB_CHAT_EVENT, handler);
        return () => window.removeEventListener(OPEN_WEB_CHAT_EVENT, handler);
    }, []);

    // Lắng nghe tin nhắn realtime từ /topic/web-chat/{userId}
    // Backend fanout tới ứng viên + TẤT CẢ HR đang hoạt động của tiệm (HR1, HR2...).
    useEffect(() => {
        if (!stompClient || !stompClient.connected || !currentUser?.id) return;
        const myId = Number(currentUser.id);

        const sub = stompClient.subscribe(`/topic/web-chat/${myId}`, (frame) => {
            if (!frame.body) return;
            try {
                const incoming: IWebChatMessage = JSON.parse(frame.body);
                const incomingKey = getThreadKey(incoming);
                const active = selectedContactRef.current;
                const isViewingThread = openRef.current && active && getThreadKey(active) === incomingKey;

                const isIncomingFromOtherSide = incoming.companyId && incoming.candidateId
                    ? (Number(incoming.candidateId) === myId
                        ? incoming.senderType === 'BAKERY_STAFF'
                        : incoming.senderType === 'CANDIDATE')
                    : Number(incoming.receiverId) === myId;

                if (isViewingThread) {
                    setMessages(prev => prev.some(m => Number(m.id) === Number(incoming.id)) ? prev : [...prev, incoming]);
                    if (isIncomingFromOtherSide) {
                        const markPromise = incoming.companyId && incoming.candidateId
                            ? callMarkWebChatThreadRead(incoming.companyId, incoming.candidateId)
                            : callMarkWebChatRead(Number(incoming.senderId));
                        markPromise
                            .then((res) => {
                                if (res?.data !== undefined) {
                                    publishUnreadCount(res.data.unreadCount || 0);
                                }
                                loadContacts();
                            })
                            .catch(() => loadContacts());
                        return;
                    }
                } else if (isIncomingFromOtherSide) {
                    loadUnread();
                }
                loadContacts();
            } catch {
                // ignore malformed frame
            }
        });
        return () => sub.unsubscribe();
    }, [stompClient, currentUser?.id, loadContacts, loadUnread]);

    // Fallback nhẹ nếu WebSocket tạm ngắt
    useEffect(() => {
        if (!open || !isAuthenticated || (stompClient && stompClient.connected)) return;
        const timer = setInterval(() => {
            loadContacts();
            if (selectedContactRef.current) {
                loadConversation(selectedContactRef.current);
            }
        }, 8000);
        return () => clearInterval(timer);
    }, [open, isAuthenticated, stompClient, loadContacts, loadConversation]);

    const handleSelectContact = (item: IWebChatContact) => {
        if (getThreadKey(selectedContact) !== getThreadKey(item)) {
            setContextJobId(undefined);
            setInputValue('');
        }
        selectedContactRef.current = item;
        setSelectedContact(item);
    };

    const handleSend = async () => {
        if (!selectedContact || !inputValue.trim() || sending) return;
        const text = inputValue.trim();
        setInputValue('');
        setSending(true);
        try {
            const res = await callSendWebChatMessage({
                companyId: selectedContact.companyId,
                candidateId: selectedContact.candidateId,
                receiverId: selectedContact.userId,
                jobId: contextJobId,
                content: text
            });
            if (res?.data) {
                setMessages(prev => prev.some(m => Number(m.id) === Number(res.data!.id)) ? prev : [...prev, res.data!]);
                setContextJobId(undefined);
                loadContacts();
            } else {
                setInputValue(text);
                message.error(res?.message || 'Không gửi được tin nhắn');
            }
        } catch (err: any) {
            setInputValue(text);
            message.error(err?.response?.data?.message || 'Không gửi được tin nhắn');
        } finally {
            setSending(false);
        }
    };

    if (!isAuthenticated) return null;

    return (
        <Drawer
            title={
                <Space wrap>
                    <MessageOutlined style={{ color: '#1677ff' }} />
                    <span>JobCake Messenger</span>
                    {isStaffView ? (
                        <Tag color="blue" icon={<ShopOutlined />} style={{ margin: 0 }}>
                            Hộp thư chung: {currentUser?.company?.name}
                        </Tag>
                    ) : (
                        <Tag color="default" style={{ margin: 0 }}>Tiệm bánh ↔ Bạn</Tag>
                    )}
                </Space>
            }
            placement="right"
            width="min(760px, 96vw)"
            zIndex={1150}
            open={open}
            onClose={() => setOpen(false)}
            styles={{ body: { padding: 0, display: 'flex', height: '100%' } }}
        >
            <div style={{ display: 'flex', width: '100%', height: '100%' }}>
                {/* Danh sách hội thoại */}
                <div style={{ width: '36%', borderRight: '1px solid #e5e7eb', overflowY: 'auto', background: '#f9fafb' }}>
                    {contacts.length === 0 ? (
                        <div style={{ padding: 24 }}>
                            <Empty
                                image={Empty.PRESENTED_IMAGE_SIMPLE}
                                description={
                                    isStaffView
                                        ? "Chưa có ứng viên nào nhắn tin vào hộp thư của tiệm."
                                        : "Chưa có cuộc trò chuyện. Bạn có thể bấm 'Nhắn Tin Với Tiệm Bánh' ở trang việc làm!"
                                }
                            />
                        </div>
                    ) : (
                        <List
                            dataSource={contacts}
                            renderItem={item => {
                                const active = getThreadKey(selectedContact) === getThreadKey(item);
                                const isBakeryItem = item.roleName === 'BAKERY_INBOX';
                                return (
                                    <List.Item
                                        onClick={() => handleSelectContact(item)}
                                        style={{
                                            padding: '12px 14px',
                                            cursor: 'pointer',
                                            background: active ? '#e6f4ff' : 'transparent',
                                            borderBottom: '1px solid #f0f0f0'
                                        }}
                                    >
                                        <List.Item.Meta
                                            avatar={
                                                <Badge count={item.unreadCount} size="small">
                                                    <Avatar
                                                        style={{ backgroundColor: isBakeryItem ? '#0d9488' : '#1677ff' }}
                                                        icon={isBakeryItem ? <ShopOutlined /> : <UserOutlined />}
                                                    />
                                                </Badge>
                                            }
                                            title={
                                                <Space size={4} wrap>
                                                    <Text strong style={{ fontSize: 13 }}>{item.name}</Text>
                                                    {isBakeryItem ? (
                                                        <Tag color="cyan" style={{ fontSize: 10, margin: 0 }}>Hộp thư tiệm</Tag>
                                                    ) : (
                                                        item.companyName && <Tag color="blue" style={{ fontSize: 10, margin: 0 }}>{item.companyName}</Tag>
                                                    )}
                                                </Space>
                                            }
                                            description={
                                                <div style={{ fontSize: 12, color: '#6b7280', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                    {item.lastMessage}
                                                </div>
                                            }
                                        />
                                    </List.Item>
                                );
                            }}
                        />
                    )}
                </div>

                {/* Khung tin nhắn */}
                <div style={{ width: '64%', display: 'flex', flexDirection: 'column', height: '100%' }}>
                    {!selectedContact ? (
                        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Empty description="Chọn một cuộc trò chuyện ở bên trái để bắt đầu nhắn tin" />
                        </div>
                    ) : (
                        <>
                            <div style={{ padding: '10px 16px', borderBottom: '1px solid #e5e7eb', background: '#fff' }}>
                                <Space size={8} wrap>
                                    <Text strong>{selectedContact.name}</Text>
                                    {selectedContact.roleName === 'BAKERY_INBOX' && (
                                        <Tag color="cyan" style={{ margin: 0 }}>Hộp thư chung tuyển dụng</Tag>
                                    )}
                                </Space>
                                <div style={{ fontSize: 12, color: '#6b7280' }}>
                                    {selectedContact.roleName === 'BAKERY_INBOX'
                                        ? 'Tất cả HR đang hoạt động của tiệm đều xem và trả lời tại đây'
                                        : `${selectedContact.email}${selectedContact.companyName ? ` • ${selectedContact.companyName}` : ''}`}
                                </div>
                            </div>

                            <div style={{ flex: 1, padding: '14px 16px', overflowY: 'auto', background: '#f8fafc' }}>
                                {messages.map(msg => {
                                    const isMine = Number(msg.senderId) === Number(currentUser?.id);
                                    const isFromBakeryStaff = msg.senderType === 'BAKERY_STAFF';
                                    return (
                                        <div
                                            key={msg.id}
                                            style={{
                                                display: 'flex',
                                                justifyContent: isMine ? 'flex-end' : 'flex-start',
                                                marginBottom: 10
                                            }}
                                        >
                                            <div
                                                style={{
                                                    maxWidth: '78%',
                                                    padding: '8px 12px',
                                                    borderRadius: 10,
                                                    background: isMine ? '#1677ff' : '#ffffff',
                                                    color: isMine ? '#ffffff' : '#111827',
                                                    border: isMine ? 'none' : '1px solid #e5e7eb',
                                                    boxShadow: '0 1px 2px rgba(0,0,0,0.04)'
                                                }}
                                            >
                                                {isFromBakeryStaff && (
                                                    <div style={{ fontSize: 11, opacity: isMine ? 0.9 : 0.75, marginBottom: 3, fontWeight: 600 }}>
                                                        {isMine ? `Bạn (${msg.senderName})` : `${msg.senderName}${msg.companyName ? ` • ${msg.companyName}` : ''}`}
                                                    </div>
                                                )}
                                                {msg.jobName && (
                                                    <div style={{ fontSize: 11, opacity: 0.85, marginBottom: 4, fontWeight: 600 }}>
                                                        📌 Vị trí: {msg.jobName}
                                                    </div>
                                                )}
                                                <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 13.5 }}>
                                                    {msg.content}
                                                </div>
                                                <div style={{ fontSize: 10, opacity: 0.75, marginTop: 4, textAlign: 'right' }}>
                                                    {msg.createdAt ? dayjs(msg.createdAt).format('HH:mm DD/MM') : ''}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                                <div ref={messagesEndRef} />
                            </div>

                            <div style={{ padding: '10px 12px', borderTop: '1px solid #e5e7eb', background: '#fff' }}>
                                <Space.Compact style={{ width: '100%' }}>
                                    <Input
                                        placeholder={`Nhắn tin tới ${selectedContact.name}...`}
                                        value={inputValue}
                                        onChange={e => setInputValue(e.target.value)}
                                        onPressEnter={handleSend}
                                    />
                                    <Button type="primary" icon={<SendOutlined />} loading={sending} onClick={handleSend}>
                                        Gửi
                                    </Button>
                                </Space.Compact>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </Drawer>
    );
};

export default WebChatWidget;
