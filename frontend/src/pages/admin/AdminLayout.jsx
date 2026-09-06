import React from 'react';
import { Layout, Menu, Breadcrumb } from 'antd';
import { 
  DashboardOutlined, 
  CreditCardOutlined, 
  FileTextOutlined, 
  UserOutlined,
  SettingOutlined 
} from '@ant-design/icons';
import { Link, useLocation, Outlet } from 'react-router-dom';

const { Header, Sider, Content } = Layout;

const AdminLayout = () => {
  const location = useLocation();
  
  const menuItems = [
    {
      key: '/admin/dashboard',
      icon: <DashboardOutlined />,
      label: <Link to="/admin/dashboard">Dashboard</Link>
    },
    {
      key: 'billing',
      icon: <CreditCardOutlined />,
      label: 'Billing Management',
      children: [
        {
          key: '/admin/billing/dashboard',
          label: <Link to="/admin/billing/dashboard">Billing Dashboard</Link>
        },
        {
          key: '/admin/billing/plans',
          label: <Link to="/admin/billing/plans">Subscription Plans</Link>
        },
        {
          key: '/admin/billing/subscriptions',
          label: <Link to="/admin/billing/subscriptions">Subscriptions</Link>
        },
        {
          key: '/admin/billing/invoices',
          label: <Link to="/admin/billing/invoices">Invoices</Link>
        }
      ]
    },
    {
      key: '/admin/users',
      icon: <UserOutlined />,
      label: <Link to="/admin/users">User Management</Link>
    },
    {
      key: '/admin/settings',
      icon: <SettingOutlined />,
      label: <Link to="/admin/settings">Settings</Link>
    }
  ];

  const getBreadcrumbItems = () => {
    const pathSegments = location.pathname.split('/').filter(Boolean);
    const items = [{ title: <Link to="/admin">Admin</Link> }];
    
    let currentPath = '';
    pathSegments.slice(1).forEach((segment, index) => {
      currentPath += `/${segment}`;
      const fullPath = `/admin${currentPath}`;
      
      const title = segment
        .split('-')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
      
      if (index === pathSegments.length - 2) {
        items.push({ title });
      } else {
        items.push({ title: <Link to={fullPath}>{title}</Link> });
      }
    });
    
    return items;
  };

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider width={250} theme="light">
        <div style={{ 
          padding: '16px', 
          borderBottom: '1px solid #f0f0f0',
          textAlign: 'center',
          fontWeight: 'bold',
          fontSize: '16px'
        }}>
          DealFlow360 Admin
        </div>
        <Menu
          mode="inline"
          selectedKeys={[location.pathname]}
          defaultOpenKeys={['billing']}
          items={menuItems}
          style={{ borderRight: 0, height: '100%' }}
        />
      </Sider>
      
      <Layout>
        <Header style={{ 
          background: '#fff', 
          padding: '0 24px', 
          borderBottom: '1px solid #f0f0f0',
          display: 'flex',
          alignItems: 'center'
        }}>
          <Breadcrumb items={getBreadcrumbItems()} />
        </Header>
        
        <Content style={{ 
          margin: '0',
          background: '#f5f5f5',
          minHeight: 'calc(100vh - 64px)'
        }}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
};

export default AdminLayout;