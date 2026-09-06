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
  Descriptions,
  Divider,
  message,
  Tooltip
} from 'antd';
import { 
  SearchOutlined, 
  EyeOutlined,
  FileTextOutlined,
  CreditCardOutlined,
  ExclamationCircleOutlined
} from '@ant-design/icons';
import { adminBillingApi } from '../../api/admin-billing.api';
import { formatCurrency, formatDate, formatDateTime } from '../../utils/format';

const { Option } = Select;
const { RangePicker } = DatePicker;

const InvoiceManagement = () => {
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(false);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0 });
  const [filters, setFilters] = useState({});
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [detailModalVisible, setDetailModalVisible] = useState(false);

  useEffect(() => {
    loadInvoices();
  }, [pagination.page, pagination.limit, filters]);

  const loadInvoices = async () => {
    try {
      setLoading(true);
      const params = {
        page: pagination.page,
        limit: pagination.limit,
        ...filters
      };
      
      const response = await adminBillingApi.getInvoices(params);
      setInvoices(response.data.invoices);
      setPagination(prev => ({
        ...prev,
        total: response.data.pagination.total
      }));
    } catch (error) {
      message.error('Failed to load invoices');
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

  const handleViewInvoice = (invoice) => {
    setSelectedInvoice(invoice);
    setDetailModalVisible(true);
  };

  const columns = [
    {
      title: 'Invoice #',
      dataIndex: 'invoiceNumber',
      key: 'invoiceNumber',
      render: (number) => (
        <span style={{ fontFamily: 'monospace', fontWeight: 'bold' }}>
          {number}
        </span>
      ),
    },
    {
      title: 'Customer',
      key: 'customer',
      render: (_, record) => (
        <div>
          <div style={{ fontWeight: 'bold' }}>
            {record.subscription?.customer?.name || 'N/A'}
          </div>
          <div style={{ fontSize: '12px', color: '#666' }}>
            {record.subscription?.customer?.email || 'N/A'}
          </div>
        </div>
      ),
    },
    {
      title: 'Plan',
      key: 'plan',
      render: (_, record) => {
        if (!record.subscription?.plan) return 'One-time Invoice';
        return (
          <div>
            <Tag color={getPlanColor(record.subscription.plan.type)}>
              {record.subscription.plan.type}
            </Tag>
            <div>{record.subscription.plan.name}</div>
          </div>
        );
      },
    },
    {
      title: 'Amount',
      key: 'amount',
      render: (_, record) => (
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontWeight: 'bold', fontSize: '16px' }}>
            {formatCurrency(record.total)}
          </div>
          {record.subtotal !== record.total && (
            <div style={{ fontSize: '12px', color: '#666' }}>
              Subtotal: {formatCurrency(record.subtotal)}
            </div>
          )}
          {record.tax > 0 && (
            <div style={{ fontSize: '12px', color: '#666' }}>
              Tax: {formatCurrency(record.tax)}
            </div>
          )}
        </div>
      ),
      align: 'right',
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (status) => (
        <Tag color={getStatusColor(status)} icon={getStatusIcon(status)}>
          {status.toUpperCase()}
        </Tag>
      ),
    },
    {
      title: 'Due Date',
      dataIndex: 'dueDate',
      key: 'dueDate',
      render: (date) => {
        const isOverdue = new Date(date) < new Date() && date;
        return (
          <div style={{ color: isOverdue ? '#ff4d4f' : 'inherit' }}>
            {formatDate(date)}
            {isOverdue && (
              <div style={{ fontSize: '10px', color: '#ff4d4f' }}>
                OVERDUE
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: 'Billing Period',
      key: 'period',
      render: (_, record) => (
        <div style={{ fontSize: '12px' }}>
          {record.billingPeriodStart && record.billingPeriodEnd ? (
            <>
              <div>{formatDate(record.billingPeriodStart)}</div>
              <div>to {formatDate(record.billingPeriodEnd)}</div>
            </>
          ) : (
            'One-time'
          )}
        </div>
      ),
    },
    {
      title: 'Payments',
      key: 'payments',
      render: (_, record) => (
        <div>
          {record.payments?.length || 0} payment
          {record.payments?.length !== 1 ? 's' : ''}
          {record.paidAt && (
            <div style={{ fontSize: '12px', color: '#52c41a' }}>
              Paid {formatDate(record.paidAt)}
            </div>
          )}
        </div>
      ),
      align: 'center',
    },
    {
      title: 'Actions',
      key: 'actions',
      render: (_, record) => (
        <Space>
          <Tooltip title="View Details">
            <Button
              type="text"
              icon={<EyeOutlined />}
              onClick={() => handleViewInvoice(record)}
            />
          </Tooltip>
        </Space>
      ),
    },
  ];

  const getStatusColor = (status) => {
    const colors = {
      draft: 'default',
      pending: 'orange',
      paid: 'green',
      failed: 'red',
      refunded: 'purple'
    };
    return colors[status] || 'default';
  };

  const getStatusIcon = (status) => {
    const icons = {
      draft: <FileTextOutlined />,
      pending: <ExclamationCircleOutlined />,
      paid: <CreditCardOutlined />,
      failed: <ExclamationCircleOutlined />,
      refunded: <CreditCardOutlined />
    };
    return icons[status];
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

  return (
    <div style={{ padding: '24px' }}>
      <Card title="Invoice Management" style={{ marginBottom: '24px' }}>
        <div style={{ 
          display: 'grid', 
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', 
          gap: '16px',
          marginBottom: '24px'
        }}>
          <Input
            placeholder="Search invoices..."
            prefix={<SearchOutlined />}
            onChange={(e) => handleFilterChange('search', e.target.value)}
          />
          
          <Select
            placeholder="Filter by status"
            allowClear
            onChange={(value) => handleFilterChange('status', value)}
          >
            <Option value="draft">Draft</Option>
            <Option value="pending">Pending</Option>
            <Option value="paid">Paid</Option>
            <Option value="failed">Failed</Option>
            <Option value="refunded">Refunded</Option>
          </Select>
          
          <RangePicker
            placeholder={['Start Date', 'End Date']}
            onChange={(dates) => {
              if (dates) {
                handleFilterChange('startDate', dates[0]?.toISOString());
                handleFilterChange('endDate', dates[1]?.toISOString());
              } else {
                handleFilterChange('startDate', null);
                handleFilterChange('endDate', null);
              }
            }}
          />

          <Select
            placeholder="Show overdue only"
            allowClear
            onChange={(value) => handleFilterChange('overdue', value)}
          >
            <Option value="true">Overdue Only</Option>
          </Select>
        </div>

        <Table
          columns={columns}
          dataSource={invoices}
          rowKey="id"
          loading={loading}
          pagination={{
            current: pagination.page,
            pageSize: pagination.limit,
            total: pagination.total,
            showSizeChanger: true,
            showQuickJumper: true,
            showTotal: (total, range) => `${range[0]}-${range[1]} of ${total} invoices`,
            onChange: (page, pageSize) => setPagination(prev => ({ ...prev, page, limit: pageSize }))
          }}
        />
      </Card>

      {/* Invoice Detail Modal */}
      <Modal
        title={`Invoice ${selectedInvoice?.invoiceNumber}`}
        open={detailModalVisible}
        onCancel={() => setDetailModalVisible(false)}
        width={800}
        footer={null}
      >
        {selectedInvoice && (
          <div>
            <Descriptions bordered column={2} size="small">
              <Descriptions.Item label="Customer" span={2}>
                <strong>{selectedInvoice.subscription?.customer?.name || 'N/A'}</strong>
                <br />
                {selectedInvoice.subscription?.customer?.email}
              </Descriptions.Item>
              
              <Descriptions.Item label="Status">
                <Tag color={getStatusColor(selectedInvoice.status)}>
                  {selectedInvoice.status.toUpperCase()}
                </Tag>
              </Descriptions.Item>
              
              <Descriptions.Item label="Currency">
                {selectedInvoice.currency}
              </Descriptions.Item>
              
              <Descriptions.Item label="Due Date">
                {formatDate(selectedInvoice.dueDate)}
              </Descriptions.Item>
              
              <Descriptions.Item label="Created">
                {formatDateTime(selectedInvoice.createdAt)}
              </Descriptions.Item>
              
              {selectedInvoice.billingPeriodStart && (
                <Descriptions.Item label="Billing Period" span={2}>
                  {formatDate(selectedInvoice.billingPeriodStart)} to{' '}
                  {formatDate(selectedInvoice.billingPeriodEnd)}
                </Descriptions.Item>
              )}
            </Descriptions>

            <Divider>Line Items</Divider>
            
            <Table
              dataSource={selectedInvoice.lineItems || []}
              columns={[
                {
                  title: 'Description',
                  dataIndex: 'description',
                  key: 'description',
                },
                {
                  title: 'Qty',
                  dataIndex: 'quantity',
                  key: 'quantity',
                  align: 'center',
                },
                {
                  title: 'Unit Price',
                  dataIndex: 'unitPrice',
                  key: 'unitPrice',
                  render: (price) => formatCurrency(price),
                  align: 'right',
                },
                {
                  title: 'Amount',
                  dataIndex: 'amount',
                  key: 'amount',
                  render: (amount) => formatCurrency(amount),
                  align: 'right',
                },
              ]}
              pagination={false}
              size="small"
              rowKey="id"
              summary={() => (
                <Table.Summary.Row>
                  <Table.Summary.Cell index={0} colSpan={3}>
                    <strong>Subtotal</strong>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={3} style={{ textAlign: 'right' }}>
                    <strong>{formatCurrency(selectedInvoice.subtotal)}</strong>
                  </Table.Summary.Cell>
                </Table.Summary.Row>
              )}
            />
            
            <div style={{ textAlign: 'right', marginTop: '16px' }}>
              {selectedInvoice.tax > 0 && (
                <div>Tax: {formatCurrency(selectedInvoice.tax)}</div>
              )}
              <div style={{ fontSize: '18px', fontWeight: 'bold' }}>
                Total: {formatCurrency(selectedInvoice.total)}
              </div>
            </div>

            {selectedInvoice.payments && selectedInvoice.payments.length > 0 && (
              <>
                <Divider>Payment History</Divider>
                <Table
                  dataSource={selectedInvoice.payments}
                  columns={[
                    {
                      title: 'Date',
                      dataIndex: 'createdAt',
                      key: 'createdAt',
                      render: (date) => formatDateTime(date),
                    },
                    {
                      title: 'Amount',
                      dataIndex: 'amount',
                      key: 'amount',
                      render: (amount) => formatCurrency(amount),
                      align: 'right',
                    },
                    {
                      title: 'Status',
                      dataIndex: 'status',
                      key: 'status',
                      render: (status) => (
                        <Tag color={getStatusColor(status)}>
                          {status.toUpperCase()}
                        </Tag>
                      ),
                    },
                    {
                      title: 'Method',
                      dataIndex: 'paymentMethodId',
                      key: 'paymentMethodId',
                      render: (id) => id ? 'Card' : 'N/A',
                    },
                  ]}
                  pagination={false}
                  size="small"
                  rowKey="id"
                />
              </>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};

export default InvoiceManagement;