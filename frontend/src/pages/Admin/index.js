import React from 'react';
import { Route, Switch } from 'react-router';
import { NavLink } from 'react-router-dom';
import BuildInfo from '../../components/BuildInfo';
import { isNonProductionEnvironment } from '../../utils/environment';
import CourseEdit from './CourseEdit';
import Courses from './Courses';
import Diag from './diag';
import EmailTesting from './EmailTesting';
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

  return (
    <>
      <h1>Admin</h1>
      <h2>Support</h2>
      <div className="margin-bottom-2 flex-wrap display-flex flex-gap-1">
        <NavLink activeClassName="usa-button--active" className="usa-button" to="/admin/courses">
          Courses
        </NavLink>
        <NavLink activeClassName="usa-button--active" className="usa-button" to="/admin/diag">
          Diag
        </NavLink>
        {showEmailTesting && (
          <NavLink
            activeClassName="usa-button--active"
            className="usa-button"
            to="/admin/email-testing"
          >
            Email testing
          </NavLink>
        )}
        <NavLink activeClassName="usa-button--active" className="usa-button" to="/admin/goals">
          Goals
        </NavLink>
        <NavLink activeClassName="usa-button--active" className="usa-button" to="/admin/flags">
          Feature flags
        </NavLink>
        <NavLink
          activeClassName="usa-button--active"
          className="usa-button"
          to="/admin/national-centers"
        >
          National centers
        </NavLink>
        <NavLink
          activeClassName="usa-button--active"
          className="usa-button"
          to="/admin/notification-subscriptions"
        >
          Notification subscriptions
        </NavLink>
        <NavLink
          activeClassName="usa-button--active"
          className="usa-button"
          to="/admin/site-alerts"
        >
          Site alerts
        </NavLink>
        <NavLink
          activeClassName="usa-button--active"
          className="usa-button"
          to="/admin/training-reports"
        >
          Training Reports
        </NavLink>
        <NavLink activeClassName="usa-button--active" className="usa-button" to="/admin/users">
          Users
        </NavLink>
        <NavLink activeClassName="usa-button--active" className="usa-button" to="/admin/ss">
          SS
        </NavLink>
        <NavLink
          activeClassName="usa-button--active"
          className="usa-button"
          to="/admin/feed-preview"
        >
          Confluence feed preview
        </NavLink>
      </div>
      <h2>Engineer only</h2>
      <div className="margin-bottom-2">
        <NavLink activeClassName="usa-button--active" className="usa-button" to="/admin/redis">
          Redis info
        </NavLink>
      </div>
      <Switch>
        <Route path="/admin/users/:userId?" render={({ match }) => <User match={match} />} />
        <Route path="/admin/ss/" render={({ match }) => <SS match={match} />} />
        <Route path="/admin/diag/" render={({ match }) => <Diag match={match} />} />
        {showEmailTesting && <Route path="/admin/email-testing/" render={() => <EmailTesting />} />}
        <Route path="/admin/flags/" render={({ match }) => <Flags match={match} />} />
        <Route path="/admin/site-alerts/" render={({ match }) => <SiteAlerts match={match} />} />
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
      </Switch>
      <BuildInfo />
    </>
  );
}

export default Admin;
