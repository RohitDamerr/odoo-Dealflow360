import React, { useState, useEffect } from 'react';
import { 
  Card, 
  Table, 
  Button, 
  Space, 
  Tag, 
  Modal, 
  Form, 
  Input, 
  InputNumber, 
  Select, 
  Switch, 
  message,
  Popconfirm,
  Typography
} from 'antd';
import { 
  PlusOutlined, 
  EditOutlined, 
  DeleteOutlined, 
  DollarOutlined 
} from '@ant-design/icons';
import { adminBillingApi } from '../../api/admin-billing.api';
import { formatCurrency } from '../../utils/format';

const { Title } = Typography;
const { Option } = Select;
const { TextArea } = Input;

const SubscriptionPlans = () => {
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingPlan, setEditingPlan] = useState(null);
  const [form] = Form.useForm();

  useEffect(() => {
    loadPlans();
  }, []);

  const loadPlans = async () => {
    try {
      setLoading(true);
      const response = await adminBillingApi.getPlans();
      setPlans(response.data);
    } catch (error) {
      message.error('Failed to load subscription plans');
    } finally {
      setLoading(false);
    }
  };

  const handleCreatePlan = () => {
    setEditingPlan(null);
    form.resetFields();
    setModalVisible(true);
  };

  const handleEditPlan = (plan) => {
    setEditingPlan(plan);
    form.setFieldsValue({
      ...plan,
      features: Array.isArray(plan.features?.features) 
        ? plan.features.features.join('\n')
        : ''
    });
    setModalVisible(true);
  };

  const handleSubmit = async (values) => {
    try {
      const planData = {
        ...values,
        features: {
          ...values.features,
          features: values.featuresText ? values.featuresText.split('\n').filter(f => f.trim()) : []
        }
      };
      delete planData.featuresText;

      if (editingPlan) {
        await adminBillingApi.updatePlan(editingPlan.id, planData);
        message.success('Plan updated successfully');
      } else {
        await adminBillingApi.createPlan(planData);
        message.success('Plan created successfully');
      }

      setModalVisible(false);
      loadPlans();
    } catch (error) {
      message.error(`Failed to ${editingPlan ? 'update' : 'create'} plan`);
    }
  };

  const handleDeactivatePlan = async (planId) => {
    try {
      await adminBillingApi.deactivatePlan(planId);
      message.success('Plan deactivated successfully');
      loadPlans();
    } catch (error) {
      message.error('Failed to deactivate plan');
    }
  };

  const columns = [
    {
      title: 'Plan Name',
      dataIndex: 'name',
      key: 'name',
      render: (text, record) => (
        <Space>
          <Tag color={getPlanColor(record.type)}>{record.type}</Tag>
          <strong>{text}</strong>
        </Space>
      ),
    },
    {
      title: 'Monthly Price',
      dataIndex: 'monthlyPrice',
      key: 'monthlyPrice',
      render: (price) => formatCurrency(price),
      align: 'right'
    },
    {
      title: 'Yearly Price',
      dataIndex: 'yearlyPrice',
      key: 'yearlyPrice',
      render: (price, record) => {
        const discount = record.monthlyPrice > 0 
          ? Math.round((1 - (price / (record.monthlyPrice * 12))) * 100)
          : 0;
        return (
          <Space direction="vertical" size={0}>
            <span>{formatCurrency(price)}</span>
            {discount > 0 && (
              <Tag color="green" size="small">{discount}% off</Tag>
            )}
          </Space>
        );
      },
      align: 'right'
    },
    {
      title: 'Quotation Limit',
      dataIndex: 'quotationLimit',
      key: 'quotationLimit',
      render: (limit) => limit ? limit.toLocaleString() : 'Unlimited',
      align: 'center'
    },
    {
      title: 'Trial Days',
      dataIndex: 'trialDays',
      key: 'trialDays',
      align: 'center'
    },
    {
      title: 'Active Subscriptions',
      dataIndex: '_count',
      key: 'subscriptionCount',
      render: (count) => count?.customerSubscriptions || 0,
      align: 'center'
    },
    {
      title: 'Status',
      dataIndex: 'isActive',
      key: 'isActive',
      render: (isActive) => (
        <Tag color={isActive ? 'green' : 'red'}>
          {isActive ? 'Active' : 'Inactive'}
        </Tag>
      ),
      align: 'center'
    },
    {
      title: 'Actions',
      key: 'actions',
      render: (_, record) => (
        <Space>
          <Button 
            type="text" 
            icon={<EditOutlined />} 
            onClick={() => handleEditPlan(record)}
          />
          <Popconfirm
            title="Are you sure you want to deactivate this plan?"
            description="This will prevent new subscriptions but existing ones will continue."
            onConfirm={() => handleDeactivatePlan(record.id)}
            disabled={!record.isActive}
          >
            <Button 
              type="text" 
              danger 
              icon={<DeleteOutlined />}
              disabled={!record.isActive}
            />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  function getPlanColor(planType) {
    const colors = {
      free: 'default',
      starter: 'blue',
      professional: 'green',
      enterprise: 'gold'
    };
    return colors[planType] || 'default';
  }

  return (
    <div style={{ padding: '24px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <Title level={2} style={{ margin: 0 }}>Subscription Plans</Title>
        <Button 
          type="primary" 
          icon={<PlusOutlined />} 
          onClick={handleCreatePlan}
        >
          Create Plan
        </Button>
      </div>

      <Card>
        <Table
          columns={columns}
          dataSource={plans}
          rowKey="id"
          loading={loading}
          pagination={false}
        />
      </Card>

      <Modal
        title={`${editingPlan ? 'Edit' : 'Create'} Subscription Plan`}
        open={modalVisible}
        onCancel={() => setModalVisible(false)}
        onOk={form.submit}
        width={800}
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={handleSubmit}
        >
          <Form.Item
            label="Plan Name"
            name="name"
            rules={[{ required: true, message: 'Please enter plan name' }]}
          >
            <Input placeholder="e.g., Professional Plan" />
          </Form.Item>

          <Form.Item
            label="Plan Type"
            name="type"
            rules={[{ required: true, message: 'Please select plan type' }]}
          >
            <Select placeholder="Select plan type">
              <Option value="free">Free</Option>
              <Option value="starter">Starter</Option>
              <Option value="professional">Professional</Option>
              <Option value="enterprise">Enterprise</Option>
            </Select>
          </Form.Item>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <Form.Item
              label="Monthly Price ($)"
              name="monthlyPrice"
              rules={[{ required: true, message: 'Please enter monthly price' }]}
            >
              <InputNumber
                min={0}
                step={0.01}
                style={{ width: '100%' }}
                prefix={<DollarOutlined />}
              />
            </Form.Item>

            <Form.Item
              label="Yearly Price ($)"
              name="yearlyPrice"
              rules={[{ required: true, message: 'Please enter yearly price' }]}
            >
              <InputNumber
                min={0}
                step={0.01}
                style={{ width: '100%' }}
                prefix={<DollarOutlined />}
              />
            </Form.Item>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <Form.Item
              label="Quotation Limit"
              name="quotationLimit"
              help="Leave empty for unlimited"
            >
              <InputNumber
                min={1}
                style={{ width: '100%' }}
                placeholder="e.g., 100"
              />
            </Form.Item>

            <Form.Item
              label="Trial Days"
              name="trialDays"
            >
              <InputNumber
                min={0}
                max={365}
                style={{ width: '100%' }}
                placeholder="e.g., 14"
              />
            </Form.Item>
          </div>

          <Form.Item
            label="Features (one per line)"
            name="featuresText"
          >
            <TextArea
              rows={6}
              placeholder="e.g.,&#10;Unlimited quotations&#10;Priority support&#10;Advanced reporting"
            />
          </Form.Item>

          <Form.Item
            name="isActive"
            valuePropName="checked"
          >
            <Switch checkedChildren="Active" unCheckedChildren="Inactive" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default SubscriptionPlans;