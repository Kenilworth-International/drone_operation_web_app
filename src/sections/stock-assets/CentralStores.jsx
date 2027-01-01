import React, { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import '../../styles/centralStoresModule.css';
import { AdminStockPage, AdminSubTabs } from './shell/AdminStockShell';
import RequestQueue from './RequestQueue';
import IssueItemsServices from './IssueItemsServices';
import NeedToProcureQueue from './NeedToProcureQueue';

const TABS = [
  { key: 'queue', label: 'Request Queue', path: '/home/stock-assets/central-stores/request-queue' },
  { key: 'issue', label: 'Issue Items/Services', path: '/home/stock-assets/central-stores/issue-items-services' },
  { key: 'need', label: 'Need to Procure Queue', path: '/home/stock-assets/central-stores/need-to-procure-queue' },
];

const detectTabFromPath = (path) => {
  if (path.includes('/issue-items-services')) return 'issue';
  if (path.includes('/need-to-procure-queue')) return 'need';
  return 'queue';
};

const CentralStores = () => {
  const routerLocation = useLocation();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState(detectTabFromPath(routerLocation.pathname));

  useEffect(() => {
    setActiveTab(detectTabFromPath(routerLocation.pathname));
  }, [routerLocation.pathname]);

  if (routerLocation.pathname.includes('/request-items-services')) {
    return (
      <Navigate
        to={{ pathname: '/home/stock-assets/central-stores/request-queue', search: routerLocation.search }}
        replace
      />
    );
  }

  if (
    routerLocation.pathname === '/home/stock-assets/central-stores'
    || routerLocation.pathname === '/home/stock-assets/central-stores/'
  ) {
    return (
      <Navigate
        to={{ pathname: '/home/stock-assets/central-stores/request-queue', search: routerLocation.search }}
        replace
      />
    );
  }

  return (
    <AdminStockPage>
      <AdminSubTabs
        tabs={TABS}
        active={activeTab}
        onChange={(key) => {
          const tab = TABS.find((t) => t.key === key) || TABS[0];
          setActiveTab(tab.key);
          navigate({ pathname: tab.path, search: routerLocation.search });
        }}
      />
      {activeTab === 'queue' ? <RequestQueue /> : null}
      {activeTab === 'issue' ? <IssueItemsServices /> : null}
      {activeTab === 'need' ? <NeedToProcureQueue /> : null}
    </AdminStockPage>
  );
};

export default CentralStores;
