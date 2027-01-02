import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { SessionProvider, useSession } from './lib/useSession';
import { AppShell } from './components/AppShell';
import Login from './screens/login';
import PasswordReset from './screens/password-reset';
import PasswordResetConfirm from './screens/password-reset-confirm';
import InvitationAcceptance from './screens/invitation-acceptance';
import SignupScreen from './screens/signup';
import SignupVerifyScreen from './screens/signup-verify';
import { SelfSignupGate } from './screens/self-signup-gate';
import { AccountSecurityGate } from './screens/account-security-gate';
import Account from './screens/account';
import AccountSecurity from './screens/account-security';
import TenantSecurity from './screens/tenant-security';
import SeriesList from './screens/series-list';
import SeriesNew from './screens/series-new';
import SeriesDetail from './screens/series-detail';
import ArticleList from './screens/article-list';
import ArticleDetail from './screens/article-detail';
import ArticleDeliveryNew from './screens/article-delivery-new';
import WriterList from './screens/writer-list';
import WriterNew from './screens/writer-new';
import WriterDetail from './screens/writer-detail';
import ReviewerList from './screens/reviewer-list';
import ReviewerNew from './screens/reviewer-new';
import ReviewerDetail from './screens/reviewer-detail';
import SourceMaterialList from './screens/source-material-list';
import SourceMaterialNew from './screens/source-material-new';
import SourceMaterialDetail from './screens/source-material-detail';
import DeliveryList from './screens/delivery-list';
import UserList from './screens/user-list';
import UserNew from './screens/user-new';
import UserDetail from './screens/user-detail';
import RoleList from './screens/role-list';
import RoleNew from './screens/role-new';
import RoleDetail from './screens/role-detail';
import DeliveryChannelList from './screens/delivery-channel-list';
import DeliveryChannelNew from './screens/delivery-channel-new';
import DeliveryChannelDetail from './screens/delivery-channel-detail';
import AdminTenantList from './screens/admin-tenant-list';
import AdminTenantNew from './screens/admin-tenant-new';
import AdminTenantDetail from './screens/admin-tenant-detail';
import AdminLlmUsages from './screens/admin-llm-usages';
import { LegalDocumentGate } from './screens/legal-document';
import { legalDocumentSlugs } from './lib/legalDocumentSlug';
function Protected({ children }: { children: JSX.Element }): JSX.Element {
  const { user, loading } = useSession();
  if (loading) return <div className="state-view">読み込み中</div>;
  return user ? (
    <AppShell>{children}</AppShell>
  ) : (
    <Navigate to="/login" replace />
  );
}
export function App(): JSX.Element {
  return (
    <BrowserRouter>
      <SessionProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/password-reset" element={<PasswordReset />} />
          <Route
            path="/password-reset/confirm"
            element={<PasswordResetConfirm />}
          />
          <Route
            path="/invitations/:token"
            element={<InvitationAcceptance />}
          />
          <Route
            path="/signup"
            element={
              <SelfSignupGate>
                <SignupScreen />
              </SelfSignupGate>
            }
          />
          <Route
            path="/signup/verify"
            element={
              <SelfSignupGate>
                <SignupVerifyScreen />
              </SelfSignupGate>
            }
          />
          <Route
            path="/account"
            element={
              <Protected>
                <Account />
              </Protected>
            }
          />
          <Route
            path="/account/security"
            element={
              <Protected>
                <AccountSecurityGate>
                  <AccountSecurity />
                </AccountSecurityGate>
              </Protected>
            }
          />
          <Route
            path="/:slug/settings/security"
            element={
              <Protected>
                <AccountSecurityGate>
                  <TenantSecurity />
                </AccountSecurityGate>
              </Protected>
            }
          />
          <Route
            path="/:slug/series"
            element={
              <Protected>
                <SeriesList />
              </Protected>
            }
          />
          <Route
            path="/:slug/series/new"
            element={
              <Protected>
                <SeriesNew />
              </Protected>
            }
          />
          <Route
            path="/:slug/series/:id"
            element={
              <Protected>
                <SeriesDetail />
              </Protected>
            }
          />
          <Route
            path="/:slug/articles"
            element={
              <Protected>
                <ArticleList />
              </Protected>
            }
          />
          <Route
            path="/:slug/articles/:id"
            element={
              <Protected>
                <ArticleDetail />
              </Protected>
            }
          />
          <Route
            path="/:slug/articles/:id/deliveries/new"
            element={
              <Protected>
                <ArticleDeliveryNew />
              </Protected>
            }
          />
          <Route
            path="/:slug/writers"
            element={
              <Protected>
                <WriterList />
              </Protected>
            }
          />
          <Route
            path="/:slug/writers/new"
            element={
              <Protected>
                <WriterNew />
              </Protected>
            }
          />
          <Route
            path="/:slug/writers/:id"
            element={
              <Protected>
                <WriterDetail />
              </Protected>
            }
          />
          <Route
            path="/:slug/reviewers"
            element={
              <Protected>
                <ReviewerList />
              </Protected>
            }
          />
          <Route
            path="/:slug/reviewers/new"
            element={
              <Protected>
                <ReviewerNew />
              </Protected>
            }
          />
          <Route
            path="/:slug/reviewers/:id"
            element={
              <Protected>
                <ReviewerDetail />
              </Protected>
            }
          />
          <Route
            path="/:slug/source-materials"
            element={
              <Protected>
                <SourceMaterialList />
              </Protected>
            }
          />
          <Route
            path="/:slug/source-materials/new"
            element={
              <Protected>
                <SourceMaterialNew />
              </Protected>
            }
          />
          <Route
            path="/:slug/source-materials/:id"
            element={
              <Protected>
                <SourceMaterialDetail />
              </Protected>
            }
          />
          <Route
            path="/:slug/deliveries"
            element={
              <Protected>
                <DeliveryList />
              </Protected>
            }
          />
          <Route
            path="/:slug/users"
            element={
              <Protected>
                <UserList />
              </Protected>
            }
          />
          <Route
            path="/:slug/users/new"
            element={
              <Protected>
                <UserNew />
              </Protected>
            }
          />
          <Route
            path="/:slug/users/:id"
            element={
              <Protected>
                <UserDetail />
              </Protected>
            }
          />
          <Route
            path="/:slug/roles"
            element={
              <Protected>
                <RoleList />
              </Protected>
            }
          />
          <Route
            path="/:slug/roles/new"
            element={
              <Protected>
                <RoleNew />
              </Protected>
            }
          />
          <Route
            path="/:slug/roles/:id"
            element={
              <Protected>
                <RoleDetail />
              </Protected>
            }
          />
          <Route
            path="/:slug/delivery-channels"
            element={
              <Protected>
                <DeliveryChannelList />
              </Protected>
            }
          />
          <Route
            path="/:slug/delivery-channels/new"
            element={
              <Protected>
                <DeliveryChannelNew />
              </Protected>
            }
          />
          <Route
            path="/:slug/delivery-channels/:id"
            element={
              <Protected>
                <DeliveryChannelDetail />
              </Protected>
            }
          />
          <Route
            path="/admin/tenants"
            element={
              <Protected>
                <AdminTenantList />
              </Protected>
            }
          />
          <Route
            path="/admin/tenants/new"
            element={
              <Protected>
                <AdminTenantNew />
              </Protected>
            }
          />
          <Route
            path="/admin/tenants/:slug"
            element={
              <Protected>
                <AdminTenantDetail />
              </Protected>
            }
          />
          <Route
            path="/admin/llm-usages"
            element={
              <Protected>
                <AdminLlmUsages />
              </Protected>
            }
          />
          <Route
            path={`/legal/${legalDocumentSlugs.terms_of_service}`}
            element={<LegalDocumentGate kind="terms_of_service" />}
          />
          <Route
            path={`/legal/${legalDocumentSlugs.privacy_policy}`}
            element={<LegalDocumentGate kind="privacy_policy" />}
          />
          <Route
            path={`/legal/${legalDocumentSlugs.specified_commercial_transactions}`}
            element={
              <LegalDocumentGate kind="specified_commercial_transactions" />
            }
          />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </SessionProvider>
    </BrowserRouter>
  );
}
export default App;
