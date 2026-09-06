import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import billingApi from '../../../api/billing.api';

export default function PlanSelection() {
  const [plans, setPlans] = useState([]);
  const [currentSubscription, setCurrentSubscription] = useState(null);
  const [billingCycle, setBillingCycle] = useState('monthly');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      setLoading(true);
      const [plansData, subscriptionData] = await Promise.all([
        billingApi.getPlans(),
        billingApi.getSubscription().catch(() => null)
      ]);
      setPlans(plansData);
      setCurrentSubscription(subscriptionData);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load plans');
    } finally {
      setLoading(false);
    }
  };

  const handleSelectPlan = async (plan) => {
    if (!currentSubscription) {
      // New subscription
      if (plan.type === 'free' || plan.monthlyPrice === 0) {
        try {
          await billingApi.createSubscription(plan.id, billingCycle);
          alert('Subscription created successfully!');
          navigate('/portal/billing');
        } catch (err) {
          alert(err.response?.data?.message || 'Failed to create subscription');
        }
      } else {
        // Need payment method for paid plans
        navigate('/portal/billing/payment-methods', { 
          state: { planId: plan.id, billingCycle } 
        });
      }
      return;
    }

    // Upgrade or downgrade
    const currentPrice = currentSubscription.billingCycle === 'monthly' 
      ? currentSubscription.plan.monthlyPrice 
      : currentSubscription.plan.yearlyPrice;
    const newPrice = billingCycle === 'monthly' ? plan.monthlyPrice : plan.yearlyPrice;

    if (plan.id === currentSubscription.planId) {
      alert('You are already on this plan');
      return;
    }

    try {
      if (newPrice > currentPrice) {
        // Upgrade
        if (confirm('Upgrade now? You will be charged the prorated amount immediately.')) {
          await billingApi.upgradeSubscription(plan.id, billingCycle);
          alert('Plan upgraded successfully!');
          navigate('/portal/billing');
        }
      } else {
        // Downgrade
        if (confirm('Schedule downgrade? Your plan will change at the end of your current billing period.')) {
          await billingApi.downgradeSubscription(plan.id, billingCycle);
          alert('Downgrade scheduled successfully!');
          navigate('/portal/billing');
        }
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to change plan');
    }
  };

  if (loading) {
    return (
      <div className="loading-spinner">
        <div className="spinner"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="plan-selection">
        <div className="error-message">{error}</div>
      </div>
    );
  }

  const sortedPlans = [...plans].sort((a, b) => {
    const priceA = billingCycle === 'monthly' ? a.monthlyPrice : a.yearlyPrice;
    const priceB = billingCycle === 'monthly' ? b.monthlyPrice : b.yearlyPrice;
    return priceA - priceB;
  });

  return (
    <div className="plan-selection">
      <h1>Choose Your Plan</h1>
      <p className="subtitle">
        Select the perfect plan for your business needs
      </p>

      <div className="billing-cycle-toggle">
        <button
          className={billingCycle === 'monthly' ? 'active' : ''}
          onClick={() => setBillingCycle('monthly')}
        >
          Monthly
        </button>
        <button
          className={billingCycle === 'yearly' ? 'active' : ''}
          onClick={() => setBillingCycle('yearly')}
        >
          Yearly (Save 17%)
        </button>
      </div>

      <div className="plans-grid">
        {sortedPlans.map((plan, index) => {
          const price = billingCycle === 'monthly' ? plan.monthlyPrice : plan.yearlyPrice;
          const isCurrent = currentSubscription?.planId === plan.id;
          const isRecommended = plan.type === 'professional';

          return (
            <div 
              key={plan.id} 
              className={`plan-card ${isCurrent ? 'current' : ''} ${isRecommended ? 'recommended' : ''}`}
            >
              {isCurrent && <div className="plan-badge">Current Plan</div>}
              {isRecommended && !isCurrent && <div className="plan-badge">Recommended</div>}

              <h3>{plan.name}</h3>
              <div className="price">
                ${price}
                <span className="period">/{billingCycle === 'monthly' ? 'mo' : 'yr'}</span>
              </div>
              <p className="quotation-limit">
                {plan.quotationLimit 
                  ? `${plan.quotationLimit} quotations/month` 
                  : 'Unlimited quotations'}
              </p>

              <ul className="features">
                {plan.features.map((feature, idx) => (
                  <li key={idx}>{feature}</li>
                ))}
              </ul>

              <button
                className="select-plan-btn"
                onClick={() => handleSelectPlan(plan)}
                disabled={isCurrent && currentSubscription?.billingCycle === billingCycle}
              >
                {isCurrent && currentSubscription?.billingCycle === billingCycle
                  ? 'Current Plan'
                  : currentSubscription && price > (currentSubscription.billingCycle === 'monthly' 
                      ? currentSubscription.plan.monthlyPrice 
                      : currentSubscription.plan.yearlyPrice)
                  ? 'Upgrade Now'
                  : currentSubscription
                  ? 'Downgrade'
                  : 'Select Plan'}
              </button>

              {plan.trialDays > 0 && !currentSubscription && (
                <p style={{ 
                  textAlign: 'center', 
                  color: 'var(--success)', 
                  fontSize: '0.875rem',
                  marginTop: '0.75rem',
                  fontWeight: 600
                }}>
                  {plan.trialDays}-day free trial
                </p>
              )}
            </div>
          );
        })}
      </div>

      <div style={{ textAlign: 'center', marginTop: '2rem' }}>
        <button
          onClick={() => navigate('/portal/billing')}
          style={{
            padding: '0.75rem 2rem',
            background: 'var(--bg-soft)',
            color: 'var(--text)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-control)',
            fontSize: '1rem',
            fontWeight: 600,
            cursor: 'pointer'
          }}
        >
          Back to Dashboard
        </button>
      </div>
    </div>
  );
}
