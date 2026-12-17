import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { DEFAULT_SETTINGS } from '../../../ManageNotifications';
import TrainingReportNotifications from '../TrainingReportNotifications';

function Wrapper() {
  const methods = useForm();
  return (
    <FormProvider {...methods}>
      <TrainingReportNotifications />
    </FormProvider>
  );
}

function WrapperWithVerifiedEmail() {
  const methods = useForm({ defaultValues: DEFAULT_SETTINGS });
  return (
    <FormProvider {...methods}>
      <TrainingReportNotifications emailVerified />
    </FormProvider>
  );
}

function renderComponent() {
  render(<Wrapper />);
}

describe('TrainingReportNotifications', () => {
  it('renders column headers', () => {
    renderComponent();

    expect(screen.getByText('Event')).toBeInTheDocument();
    expect(screen.getByText('In-app')).toBeInTheDocument();
    expect(screen.getAllByText('Email').length).toBeGreaterThan(0);
  });

  it('renders group controller label', () => {
    renderComponent();

    expect(
      screen.getByText('Set preferences for all Training Report notifications')
    ).toBeInTheDocument();
  });

  it('renders expected row labels', () => {
    renderComponent();

    expect(
      screen.getByText("I'm added as a Regional point of contact on a Training Report.")
    ).toBeInTheDocument();
    expect(
      screen.getByText('Someone submits a Training Report session for my approval.')
    ).toBeInTheDocument();
  });

  it('renders the event imported row with in-app and email inputs', () => {
    const { container } = render(<Wrapper />);

    expect(
      screen.getByText(
        "A new Training Report is imported into the TTA Hub where I'm the event creator."
      )
    ).toBeInTheDocument();
    expect(
      container.querySelector('input[name="inAppWhenEventImportedTrainingReport"]')
    ).toBeInTheDocument();
    expect(
      container.querySelector('[name="emailWhenEventImportedTrainingReport"]')
    ).toBeInTheDocument();
  });

  it('has a ManageNotifications default for every field it renders', () => {
    const { container } = render(<Wrapper />);

    const names = Array.from(container.querySelectorAll('[name]'))
      .map((el) => el.getAttribute('name'))
      .filter((name) => /^(email|inApp)When/.test(name));

    expect(names.length).toBeGreaterThan(0);
    names.forEach((name) => {
      expect(DEFAULT_SETTINGS).toHaveProperty(name);
    });
  });

  it('renders the session submitted collaborator row after the added as collaborator row', () => {
    renderComponent();

    const labels = [
      "I'm added as a collaborator on a Training Report.",
      "Someone submits a Training Report session for approval where I'm the creator, collaborator, or Regional point of contact.",
      'Someone submits a Training Report session for my approval.',
    ].map((label) => screen.getByText(label));

    labels.slice(1).forEach((label, index) => {
      expect(
        labels[index].compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
    });
  });

  it('offers no digest on the 20-day reminder rows', () => {
    const { container } = render(<Wrapper />);

    [
      'emailWhenEventDetails20DaysCreatorCollaborator',
      'emailWhenSessionDetails20DaysCreatorCollaborator',
    ].forEach((name) => {
      const values = Array.from(container.querySelectorAll(`[name="${name}"] option`)).map(
        (option) => option.value
      );
      expect(values).toEqual(['', 'never', 'immediately']);
    });
  });

  it('has one session details row, shared by creators, collaborators and Regional POCs', () => {
    renderComponent();

    expect(screen.getAllByText(/^Session details are not completed/)).toHaveLength(1);
  });

  it('leaves the reminder rows unchanged when the group is set to a digest', () => {
    const { container } = render(<WrapperWithVerifiedEmail />);
    const group = container.querySelector('[name="emailTrainingReports"]');
    const reminder = container.querySelector(
      '[name="emailWhenEventDetails20DaysCreatorCollaborator"]'
    );
    const other = container.querySelector('[name="emailWhenEventImportedTrainingReport"]');

    userEvent.selectOptions(group, 'immediately');
    expect(reminder).toHaveValue('immediately');

    userEvent.selectOptions(group, 'today');
    expect(other).toHaveValue('today');
    expect(reminder).toHaveValue('immediately');
  });
});
