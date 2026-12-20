import React, { useEffect, useState } from 'react';
import { Helmet } from 'react-helmet';
import { Route, Switch, useLocation } from 'react-router';
import BackLink from '../../components/BackLink';
import BuildInfo from '../../components/BuildInfo';
import { isNonProductionEnvironment } from '../../utils/environment';
import {
  AdminLanding,
  AdminNavToggle,
  AdminSideNav,
  getAdminSections,
  isFullWidthPath,
} from './AdminNav';
import './AdminLayout.css';
import CourseEdit from './CourseEdit';
import Courses from './Courses';
import Diag from './diag';
import EmailTesting from './EmailTesting';
import FeedbackSurveys from './FeedbackSurveys';
import FeedPreview from './FeedPreview';
import Flags from './Flags';
import Goals from './Goals';
import NationalCenters from './NationalCenters';
import NotificationSubscriptions from './NotificationSubscriptions';
import Redis from './Redis';
import SiteAlerts from './SiteAlerts';
import SS from './SS';
import TrainingReports from './TrainingReports';
import User from './users';

function Admin() {
  // email testing is refused by the API in production, so don't offer it there
  const showEmailTesting = isNonProductionEnvironment();

  const sections = getAdminSections(showEmailTesting);

  // wide tools (diag, sheets) start with the nav collapsed; reset only when
  // moving between wide and regular tools so a manual toggle sticks otherwise
  const { pathname } = useLocation();
  const fullWidth = isFullWidthPath(pathname);
  const isAdminHome = pathname.replace(/\/+$/, '') === '/admin';
  const [navCollapsed, setNavCollapsed] = useState(fullWidth);
  useEffect(() => {
    setNavCollapsed(fullWidth);
  }, [fullWidth]);

  return (
    <>
      <Helmet>
        <title>Admin</title>
      </Helmet>
      {!isAdminHome && <BackLink to="/admin">Back to Admin Home</BackLink>}
      <h1 className="margin-top-0 margin-bottom-2">Admin</h1>
      <div className="margin-bottom-2">
        <AdminNavToggle collapsed={navCollapsed} onToggle={() => setNavCollapsed(!navCollapsed)} />
      </div>
      <div
        className={`ttahub-admin-layout ${navCollapsed ? 'ttahub-admin-layout--collapsed' : ''}`}
      >
        <div className="ttahub-admin-layout__nav">
          <AdminSideNav sections={sections} />
        </div>
        <div className="ttahub-admin-layout__content">
          <Switch>
            <Route exact path="/admin" render={() => <AdminLanding sections={sections} />} />
            <Route path="/admin/users/:userId?" render={({ match }) => <User match={match} />} />
            <Route path="/admin/ss/" render={({ match }) => <SS match={match} />} />
            <Route path="/admin/diag/" render={({ match }) => <Diag match={match} />} />
            {showEmailTesting && (
              <Route path="/admin/email-testing/" render={() => <EmailTesting />} />
            )}
            <Route path="/admin/flags/" render={({ match }) => <Flags match={match} />} />
            <Route
              path="/admin/site-alerts/"
              render={({ match }) => <SiteAlerts match={match} />}
            />
            <Route path="/admin/redis/" render={({ match }) => <Redis match={match} />} />
            <Route
              path="/admin/national-centers/:nationalCenterId?"
              render={({ match }) => <NationalCenters match={match} />}
            />
            <Route
              path="/admin/notification-subscriptions/"
              render={() => <NotificationSubscriptions />}
            />
            <Route path="/admin/goals/" render={() => <Goals />} />
            <Route
              path="/admin/training-reports/"
              render={({ match }) => <TrainingReports match={match} />}
            />
            <Route path="/admin/courses/" render={({ match }) => <Courses match={match} />} />
            <Route
              path="/admin/course/:courseId"
              render={({ match }) => <CourseEdit match={match} />}
            />
            <Route path="/admin/feed-preview" render={() => <FeedPreview />} />
            <Route path="/admin/feedback-surveys" render={() => <FeedbackSurveys />} />
          </Switch>
        </div>
      </div>
      <BuildInfo />
    </>
  );
}

export default Admin;
