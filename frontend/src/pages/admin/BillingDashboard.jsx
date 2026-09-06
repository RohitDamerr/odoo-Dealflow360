import React, { useState, useEffect } from 'react';
import { Card, Row, Col, Statistic, Table, Tag, Button, Space, Spin, message } from 'antd';
import { 
  DollarOutlined, 
  UserAddOutlined, 
  UserDeleteOutlined, 
  ExclamationCircleOutlined,
  FileTextOutlined,
  CreditCardOutlined
} from '@ant-design/icons';
import { adminBillingApi } from '../../api/admin-billing.api';
import { formatCurrency } from '../../utils/format';

const BillingDashboard = () => {
  const [loading, setLoading] = useState(true);
  const [dashboardData, setDashboardData] = useState(null);

  useEffect(() => {
    loadDashboard();
  }, []);

  const loadDashboard = async () => {
    try {
      setLoading(true);
      const response = await adminBillingApi.getDashboard();
      setDashboardData(response.data);
    } catch (error) {
      message.error('Failed to load billing dashboard');
      console.error('Dashboard error:', error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: '50px' }}>
        <Spin size="large" />
        <p style={{ marginTop: '20px' }}>Loading billing dashboard...</p>
      </div>
    );
  }

  if (!dashboardData) {
    return <div>Failed to load dashboard data</div>;
  }

  const {
    mrr,
    arr,
    newSubscriptions,
    canceledSubscriptions,
    monthlyRevenue,
    failedPayments,
    overdueInvoices,
    planDistribution,
    churnRate
  } = dashboardData;

  const planColumns = [
    {
      title: 'Plan',
      dataIndex: 'planName',
      key: 'planName',
      render: (text, record) => (
        <Space>
          <Tag color={getPlanColor(record.planType)}>{record.planType}</Tag>
          {text}
        </Space>
      ),
    },
    {
      title: 'Active Subscriptions',
      dataIndex: 'count',
      key: 'count',
      align: 'center',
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
      <h1>Billing Dashboard</h1>
      
      {/* Key Metrics */}
      <Row gutter={[16, 16]} style={{ marginBottom: '24px' }}>
        <Col xs={24} sm={12} md={8} lg={6}>
          <Card>
            <Statistic
              title="Monthly Recurring Revenue"
              value={mrr}
              prefix={<DollarOutlined />}
              formatter={(value) => formatCurrency(value)}
              valueStyle={{ color: '#3f8600' }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={8} lg={6}>
          <Card>
            <Statistic
              title="Annual Recurring Revenue"
              value={arr}
              prefix={<DollarOutlined />}
              formatter={(value) => formatCurrency(value)}
              valueStyle={{ color: '#3f8600' }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={8} lg={6}>
          <Card>
            <Statistic
              title="Monthly Revenue"
              value={monthlyRevenue}
              prefix={<DollarOutlined />}
              formatter={(value) => formatCurrency(value)}
              valueStyle={{ color: '#1890ff' }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={8} lg={6}>
          <Card>
            <Statistic
              title="Churn Rate"
              value={churnRate}
              suffix="%"
              valueStyle={{ color: churnRate > 5 ? '#cf1322' : '#3f8600' }}
            />
          </Card>
        </Col>
      </Row>

      {/* Activity Metrics */}
      <Row gutter={[16, 16]} style={{ marginBottom: '24px' }}>
        <Col xs={24} sm={12} md={6}>
          <Card>
            <Statistic
              title="New Subscriptions"
              value={newSubscriptions}
              prefix={<UserAddOutlined />}
              valueStyle={{ color: '#3f8600' }}
            />
            <div style={{ fontSize: '12px', color: '#666', marginTop: '8px' }}>
              This month
            </div>
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card>
            <Statistic
              title="Canceled Subscriptions"
              value={canceledSubscriptions}
              prefix={<UserDeleteOutlined />}
              valueStyle={{ color: '#cf1322' }}
            />
            <div style={{ fontSize: '12px', color: '#666', marginTop: '8px' }}>
              This month
            </div>
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card>
            <Statistic
              title="Failed Payments"
              value={failedPayments}
              prefix={<CreditCardOutlined />}
              valueStyle={{ color: '#cf1322' }}
            />
            <div style={{ fontSize: '12px', color: '#666', marginTop: '8px' }}>
              This month
            </div>
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card>
            <Statistic
              title="Overdue Invoices"
              value={overdueInvoices}
              prefix={<ExclamationCircleOutlined />}
              valueStyle={{ color: overdueInvoices > 0 ? '#cf1322' : '#3f8600' }}
            />
            <div style={{ fontSize: '12px', color: '#666', marginTop: '8px' }}>
              Needs attention
            </div>
          </Card>
        </Col>
      </Row>

      {/* Plan Distribution */}
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <Card title="Plan Distribution" extra={<FileTextOutlined />}>
            <Table
              dataSource={planDistribution}
              columns={planColumns}
              pagination={false}
              size="small"
              rowKey={(record) => `${record.planType}-${record.planName}`}
            />
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card title="Quick Actions">
            <Space direction="vertical" size="middle" style={{ width: '100%' }}>
              <Button type="primary" block href="/admin/billing/plans">
                Manage Subscription Plans
              </Button>
              <Button block href="/admin/billing/subscriptions">
                View All Subscriptions
              </Button>
              <Button block href="/admin/billing/invoices">
                Manage Invoices
              </Button>
              <Button block href="/admin/billing/invoices?overdue=true" danger>
                Review Overdue Invoices ({overdueInvoices})
              </Button>
            </Space>
          </Card>
        </Col>
      </Row>
    </div>
  );
};

export default BillingDashboard;