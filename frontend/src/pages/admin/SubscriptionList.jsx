import React, { useState, useEffect } from 'react';
import {
  Card,
  Table,
  Tag,
  Button,
  Space,
  Input,
  Select,
  DatePicker,
  Modal,
  Form,
  message,
  Tooltip
} from 'antd';
import { 
  SearchOutlined, 
  StopOutlined,
  ExclamationCircleOutlined 
} from '@ant-design/icons';
import { adminBillingApi } from '../../api/admin-billing.api';
import { formatCurrency, formatDate } from '../../utils/format';

const { Option } = Select;
const { RangePicker } = DatePicker;
const { TextArea } = Input;

const SubscriptionList = () => {
  const [subscriptions, setSubscriptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0 });
  const [filters, setFilters] = useState({});
  const [cancelModalVisible, setCancelModalVisible] = useState(false);
  const [cancellingSubscription, setCancellingSubscription] = useState(null);
  const [form] = Form.useForm();

  useEffect(() => {
    loadSubscriptions();
  }, [pagination.page, pagination.limit, filters]);

  const loadSubscriptions = async () => {
    try {
      setLoading(true);
      const params = {
        page: pagination.page,
        limit: pagination.limit,
        ...filters
      };
      
      const response = await adminBillingApi.getSubscriptions(params);
      setSubscriptions(response.data.subscriptions);
      setPagination(prev => ({
        ...prev,
        total: response.data.pagination.total
      }));
    } catch (error) {
      message.error('Failed to load subscriptions');
    } finally {
      setLoading(false);
    }
  };

  const handleFilterChange = (key, value) => {
    setFilters(prev => ({
      ...prev,
      [key]: value
    }));
    setPagination(prev => ({ ...prev, page: 1 }));
  };

  const handleCancelSubscription = (subscription) => {
    setCancellingSubscription(subscription);
    form.resetFields();
    setCancelModalVisible(true);
  };

  const handleSubmitCancellation = async (values) => {
    try {
      await adminBillingApi.cancelSubscription(
        cancellingSubscription.id, 
        values.reason
      );
      message.success('Subscription canceled successfully');
      setCancelModalVisible(false);
      loadSubscriptions();
    } catch (error) {
      message.error('Failed to cancel subscription');
    }
  };

  const columns = [
    {
      title: 'Customer',
      key: 'customer',
      render: (_, record) => (
        <div>
          <div style={{ fontWeight: 'bold' }}>{record.customer.name}</div>
          <div style={{ fontSize: '12px', color: '#666' }}>
            {record.customer.email}
          </div>
          <Tag size="small" color={getTierColor(record.customer.tier)}>
            {record.customer.tier}
          </Tag>
        </div>
      ),
    },
    {
      title: 'Plan',
      key: 'plan',
      render: (_, record) => (
        <div>
          <Tag color={getPlanColor(record.plan.type)}>
            {record.plan.type}
          </Tag>
          <div>{record.plan.name}</div>
          <div style={{ fontSize: '12px', color: '#666' }}>
            {record.billingCycle}
          </div>
        </div>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (status) => (
        <Tag color={getStatusColor(status)}>
          {status.replace('_', ' ').toUpperCase()}
        </Tag>
      ),
    },
    {
      title: 'Current Period',
      key: 'period',
      render: (_, record) => (
        <div>
          <div>{formatDate(record.currentPeriodStart)}</div>
          <div style={{ fontSize: '12px', color: '#666' }}>
            to {formatDate(record.currentPeriodEnd)}
          </div>
        </div>
      ),
    },
    {
      title: 'Usage',
      key: 'usage',
      render: (_, record) => {
        const limit = record.plan.quotationLimit;
        const used = record.quotationsUsedThisPeriod;
        const percentage = limit ? Math.round((used / limit) * 100) : 0;
        
        return (
          <div>
            <div>
              {used} / {limit || '∞'} quotations
            </div>
            {limit && (
              <div style={{ fontSize: '12px', color: percentage > 90 ? '#ff4d4f' : '#666' }}>
                {percentage}% used
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: 'Invoices',
      key: 'invoices',
      render: (_, record) => (
        <Tooltip title="Click to view invoices">
          <Button 
            type="link" 
            size="small"
            href={`/admin/billing/invoices?customerId=${record.customer.id}`}
          >
            {record._count.invoices} invoices
          </Button>
        </Tooltip>
      ),
      align: 'center'
    },
    {
      title: 'Actions',
      key: 'actions',
      render: (_, record) => (
        <Space>
          {record.status !== 'canceled' && (
            <Button
              size="small"
              danger
              icon={<StopOutlined />}
              onClick={() => handleCancelSubscription(record)}
            >
              Cancel
            </Button>
          )}
        </Space>
      ),
    },
  ];

  const getStatusColor = (status) => {
    const colors = {
      active: 'green',
      trialing: 'blue',
      past_due: 'orange',
      canceled: 'red'
    };
    return colors[status] || 'default';
  };

  const getPlanColor = (planType) => {
    const colors = {
      free: 'default',
      starter: 'blue',
      professional: 'green',
      enterprise: 'gold'
    };
    return colors[planType] || 'default';
  };

  const getTierColor = (tier) => {
    const colors = {
      bronze: '#cd7f32',
      silver: '#c0c0c0',
      gold: '#ffd700',
      platinum: '#e5e4e2'
    };
    return colors[tier] || 'default';
  };

  return (
    <div style={{ padding: '24px' }}>
      <Card title="Subscription Management" style={{ marginBottom: '24px' }}>
        <div style={{ 
          display: 'grid', 
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', 
          gap: '16px',
          marginBottom: '24px'
        }}>
          <Input
            placeholder="Search customers..."
            prefix={<SearchOutlined />}
            onChange={(e) => handleFilterChange('search', e.target.value)}
          />
          
          <Select
            placeholder="Filter by status"
            allowClear
            onChange={(value) => handleFilterChange('status', value)}
          >
            <Option value="active">Active</Option>
            <Option value="trialing">Trialing</Option>
            <Option value="past_due">Past Due</Option>
            <Option value="canceled">Canceled</Option>
          </Select>
          
          <Select
            placeholder="Filter by plan type"
            allowClear
            onChange={(value) => handleFilterChange('planType', value)}
          >
            <Option value="free">Free</Option>
            <Option value="starter">Starter</Option>
            <Option value="professional">Professional</Option>
            <Option value="enterprise">Enterprise</Option>
          </Select>
        </div>

        <Table
          columns={columns}
          dataSource={subscriptions}
          rowKey="id"
          loading={loading}
          pagination={{
            current: pagination.page,
            pageSize: pagination.limit,
            total: pagination.total,
            showSizeChanger: true,
            showQuickJumper: true,
            showTotal: (total, range) => `${range[0]}-${range[1]} of ${total} subscriptions`,
            onChange: (page, pageSize) => setPagination(prev => ({ ...prev, page, limit: pageSize }))
          }}
        />
      </Card>

      <Modal
        title={
          <Space>
            <ExclamationCircleOutlined style={{ color: '#faad14' }} />
            Cancel Subscription
          </Space>
        }
        open={cancelModalVisible}
        onCancel={() => setCancelModalVisible(false)}
        onOk={form.submit}
        okText="Cancel Subscription"
        okType="danger"
      >
        {cancellingSubscription && (
          <div style={{ marginBottom: '16px' }}>
            <p>Are you sure you want to cancel the subscription for:</p>
            <div style={{ 
              background: '#f5f5f5', 
              padding: '12px', 
              borderRadius: '6px',
              marginBottom: '16px'
            }}>
              <strong>{cancellingSubscription.customer.name}</strong><br/>
              {cancellingSubscription.plan.name} ({cancellingSubscription.billingCycle})
            </div>
          </div>
        )}
        
        <Form form={form} layout="vertical" onFinish={handleSubmitCancellation}>
          <Form.Item
            label="Cancellation Reason"
            name="reason"
            rules={[{ required: true, message: 'Please provide a reason for cancellation' }]}
          >
            <TextArea 
              rows={3} 
              placeholder="Please provide a reason for this cancellation..."
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default SubscriptionList;