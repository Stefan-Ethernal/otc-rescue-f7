import type { Role } from '@otc/contract';
import { lazy } from 'react';
import { Navigate, Outlet, Route, Routes } from 'react-router';
import { Frame, SessionGate } from './frame';
import { HOME } from './lib/return-to';
import { useSession } from './lib/session';
import { NotAllowed } from './pages/not-allowed';
import { NotFound } from './pages/not-found';
import { SignIn } from './pages/sign-in';

const Cases = lazy(() => import('./pages/cases'));
const NewRequest = lazy(() => import('./pages/new-request'));
const CaseDetails = lazy(() => import('./pages/case'));
const Approvals = lazy(() => import('./pages/approvals'));
const Clients = lazy(() => import('./pages/clients'));
const Import = lazy(() => import('./pages/import'));

/** Shows the pages inside to these roles. The API decides; this only explains it beforehand. */
function Only({ roles, may }: { roles: readonly Role[]; may: string }) {
  const { user } = useSession();
  return roles.includes(user.role) ? <Outlet /> : <NotAllowed roles={roles} may={may} />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<SessionGate />}>
        <Route path="/sign-in" element={<SignIn />} />
        <Route element={<Frame />}>
          <Route index element={<Navigate to={HOME} replace />} />
          <Route path="/cases" element={<Cases />} />
          <Route path="/cases/:caseId" element={<CaseDetails />} />
          <Route path="/clients" element={<Clients />} />
          <Route element={<Only roles={['TRADER', 'APPROVER']} may="create requests" />}>
            <Route path="/cases/new" element={<NewRequest />} />
          </Route>
          <Route element={<Only roles={['APPROVER']} may="approve or reject requests" />}>
            <Route path="/approvals" element={<Approvals />} />
          </Route>
          <Route element={<Only roles={['ADMIN']} may="import clients" />}>
            <Route path="/import" element={<Import />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Route>
      </Route>
    </Routes>
  );
}
