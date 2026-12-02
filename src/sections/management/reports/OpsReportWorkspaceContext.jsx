import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

const OpsReportWorkspaceContext = createContext(null);

export function OpsReportWorkspaceProvider({ children }) {
  const [sidebar, setSidebarState] = useState(null);

  const setSidebar = useCallback((node) => {
    setSidebarState(node);
  }, []);

  const clearSidebar = useCallback(() => {
    // Avoid re-renders (and effect loops) when already cleared
    setSidebarState((prev) => (prev == null ? prev : null));
  }, []);

  // Keep setters out of the object that changes when sidebar updates so
  // consumers can safely depend on setSidebar/clearSidebar in effects.
  const value = useMemo(
    () => ({ sidebar, setSidebar, clearSidebar }),
    [sidebar, setSidebar, clearSidebar]
  );

  return (
    <OpsReportWorkspaceContext.Provider value={value}>
      {children}
    </OpsReportWorkspaceContext.Provider>
  );
}

export function useOpsReportWorkspace() {
  return useContext(OpsReportWorkspaceContext);
}
