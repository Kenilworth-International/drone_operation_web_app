import React, { useMemo, useCallback } from 'react';
import { FaWrench, FaFileAlt, FaTools } from 'react-icons/fa';
import { useLocation, useNavigate } from 'react-router-dom';
import Maintenance from './maintenance/Maintenance';
import WorkshopFloorPanel from './WorkshopFloorPanel';
import '../../styles/maintenance.css';

/**
 * Workshop hub — single Fleet entry.
 * Tabs: Maintenance (all jobs) | Incidents (approved-incident receive / Doc A / repair).
 */
function resolveWorkshopTab(search) {
  const value = new URLSearchParams(search).get('tab');
  // Legacy aliases: jobs → maintenance, floor → incidents
  if (value === 'maintenance' || value === 'jobs') return 'maintenance';
  if (value === 'incidents' || value === 'floor') return 'incidents';
  return 'incidents';
}

const Workshop = () => {
  const location = useLocation();
  const navigate = useNavigate();

  const tab = useMemo(() => resolveWorkshopTab(location.search), [location.search]);

  const setTab = useCallback((next) => {
    const params = new URLSearchParams(location.search);
    if (next === 'maintenance') params.set('tab', 'maintenance');
    else params.set('tab', 'incidents');
    const search = params.toString();
    navigate(
      { pathname: location.pathname, search: search ? `?${search}` : '' },
      { replace: true }
    );
  }, [location.pathname, location.search, navigate]);

  return (
    <div className="maintenance-container-maintenance workshop-hub-page">
      
      <div className="workshop-hub-tabs" role="tablist" aria-label="Workshop sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'maintenance'}
          className={`workshop-hub-tab${tab === 'maintenance' ? ' workshop-hub-tab--active' : ''}`}
          onClick={() => setTab('maintenance')}
        >
          <FaTools aria-hidden />
          Maintenance
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'incidents'}
          className={`workshop-hub-tab${tab === 'incidents' ? ' workshop-hub-tab--active' : ''}`}
          onClick={() => setTab('incidents')}
        >
          <FaFileAlt aria-hidden />
          Incidents
        </button>
      </div>

      <div role="tabpanel" className="workshop-hub-panel">
        {tab === 'maintenance' ? <Maintenance embedded /> : <WorkshopFloorPanel />}
      </div>
    </div>
  );
};

export default Workshop;
