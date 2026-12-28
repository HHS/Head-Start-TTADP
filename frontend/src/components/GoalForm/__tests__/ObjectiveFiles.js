import '@testing-library/jest-dom';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { GOAL_STATUS } from '@ttahub/common/src/constants';
import fetchMock from 'fetch-mock';
import React, { useState } from 'react';
import ObjectiveFiles from '../ObjectiveFiles';

const errorText = 'Upload at least one file';
const onChangeUseFiles = jest.fn();

// eslint-disable-next-line react/prop-types
const StatefulObjectiveFiles = ({ initialFiles, initialUseFiles }) => {
  const [files, setFiles] = useState(initialFiles);
  const [useFiles, setUseFiles] = useState(initialUseFiles);
  return (
    <ObjectiveFiles
      files={files}
      onChangeFiles={setFiles}
      useFiles={useFiles}
      onChangeUseFiles={(value) => {
        onChangeUseFiles(value);
        setUseFiles(value);
      }}
      objective={{ id: 1, ids: [1] }}
      onUploadFiles={jest.fn()}
      index={0}
      inputName="objectiveFiles"
      reportId={9}
      selectedObjectiveId={1}
      error={errorText}
    />
  );
};

describe('ObjectiveFiles', () => {
  it('shows files in not read only mode', async () => {
    render(
      <ObjectiveFiles
        files={[
          { originalFileName: 'TestFile1.txt', id: 1 },
          { originalFileName: 'TestFile2.txt', id: 2 },
        ]}
        onChangeFiles={jest.fn()}
        objective={{ id: 1 }}
        isOnReport={false}
        status="Draft"
        index={0}
        inputName="objectiveFiles"
        onBlur={jest.fn()}
        onUploadFiles={jest.fn()}
        goalStatus={GOAL_STATUS.IN_PROGRESS}
        userCanEdit
        selectedObjectiveId={1}
      />
    );
    expect(screen.getByText(/testfile1\.txt/i)).toBeVisible();
    expect(screen.getByText(/testfile2\.txt/i)).toBeVisible();
  });

  it('hides and shows file upload', async () => {
    render(
      <ObjectiveFiles
        files={[]}
        onChangeFiles={jest.fn()}
        objective={{ id: 1 }}
        isOnReport
        onUploadFiles={jest.fn()}
        index={0}
        inputName="objectiveFiles"
        onBlur={jest.fn()}
        status="Draft"
        goalStatus={GOAL_STATUS.IN_PROGRESS}
        userCanEdit
        selectedObjectiveId={1}
      />
    );
    let radio = screen.getByRole('radio', { name: /yes/i });
    userEvent.click(radio);
    const attachResources = await screen.findByText('Attach any non-link resources');
    expect(attachResources).toBeVisible();
    const uploadBtn = screen.getByRole('button', { name: /select and upload/i });
    expect(uploadBtn).toBeVisible();

    radio = screen.getByRole('radio', { name: /no/i });
    userEvent.click(radio);
    expect(uploadBtn).not.toBeVisible();
  });

  it("hides the file toggle if files can't be deleted", async () => {
    render(
      <ObjectiveFiles
        files={[
          {
            id: 1,
            originalFileName: 'TestFile1.txt',
            onAnyReport: true,
          },
        ]}
        onChangeFiles={jest.fn()}
        objective={{ id: 1 }}
        isOnReport
        onUploadFiles={jest.fn()}
        index={0}
        inputName="objectiveFiles"
        onBlur={jest.fn()}
        status="Draft"
        goalStatus={GOAL_STATUS.IN_PROGRESS}
        userCanEdit
        selectedObjectiveId={1}
      />
    );
    expect(screen.queryByRole('radio', { name: /yes/i })).not.toBeInTheDocument();
  });

  it('shows message if objective is not saved', async () => {
    render(
      <ObjectiveFiles
        files={[]}
        onChangeFiles={jest.fn()}
        objective={{ id: undefined }}
        isOnReport
        onUploadFiles={jest.fn()}
        index={0}
        inputName="objectiveFiles"
        onBlur={jest.fn()}
        status="Draft"
        goalStatus={GOAL_STATUS.IN_PROGRESS}
        userCanEdit
        selectedObjectiveId="new-0"
      />
    );
    expect(
      await screen.findByText('Add a TTA objective and save as draft to upload resources.')
    ).toBeVisible();
  });

  describe('keeping the answer in step with the files', () => {
    const fileOne = { originalFileName: 'TestFile1.txt', id: 1, fileSize: 100 };
    const fileTwo = { originalFileName: 'TestFile2.txt', id: 2, fileSize: 100 };
    const deleteUrl = '/api/files/report/9/file/1';

    const removeFirstFile = async () => {
      const row = screen.getByRole('row', { name: /testfile1\.txt/i });
      userEvent.click(within(row).getByRole('button'));
      userEvent.click(await screen.findByRole('button', { name: 'Confirm delete' }));
      await waitFor(() => expect(fetchMock.called(deleteUrl, { method: 'DELETE' })).toBe(true));
    };

    beforeEach(() => onChangeUseFiles.mockClear());
    afterEach(() => fetchMock.restore());

    it('switches to No when the last file is removed', async () => {
      fetchMock.delete(deleteUrl, 204);
      render(<StatefulObjectiveFiles initialFiles={[fileOne]} initialUseFiles />);
      await removeFirstFile();

      await waitFor(() => expect(screen.getByRole('radio', { name: 'No' })).toBeChecked());
      expect(onChangeUseFiles.mock.calls).toEqual([[false]]);
      expect(screen.queryByText('Attach any non-link resources')).not.toBeInTheDocument();
      expect(document.body).not.toHaveClass('usa-js-modal--active');
    });

    it('stays on Yes when other files remain', async () => {
      fetchMock.delete(deleteUrl, 204);
      render(<StatefulObjectiveFiles initialFiles={[fileOne, fileTwo]} initialUseFiles />);
      await removeFirstFile();

      await waitFor(() => expect(screen.queryByText('TestFile1.txt')).not.toBeInTheDocument());
      expect(screen.getByText('TestFile2.txt')).toBeVisible();
      expect(screen.getByRole('radio', { name: 'Yes' })).toBeChecked();
      expect(onChangeUseFiles).not.toHaveBeenCalled();
    });

    it('keeps the file and Yes when the delete fails', async () => {
      fetchMock.delete(deleteUrl, 500);
      render(<StatefulObjectiveFiles initialFiles={[fileOne]} initialUseFiles />);
      await removeFirstFile();

      expect(await screen.findByText(/there was an error deleting the file/i)).toBeVisible();
      expect(screen.getByRole('row', { name: /testfile1\.txt/i })).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: 'Yes' })).toBeChecked();
      expect(onChangeUseFiles).not.toHaveBeenCalled();
    });

    it('shows the validation error for Yes with no files until No is chosen', () => {
      render(<StatefulObjectiveFiles initialFiles={[]} initialUseFiles />);
      expect(screen.getByRole('radio', { name: 'Yes' })).toBeChecked();
      expect(screen.getByText(errorText)).toBeVisible();

      userEvent.click(screen.getByRole('radio', { name: 'No' }));
      expect(screen.queryByText(errorText)).not.toBeInTheDocument();
    });

    it('does not show the validation error when there are files', () => {
      render(<StatefulObjectiveFiles initialFiles={[fileOne]} initialUseFiles />);
      expect(screen.queryByText(errorText)).not.toBeInTheDocument();
    });

    it('does not switch a saved No to Yes when there are no files', () => {
      render(<StatefulObjectiveFiles initialFiles={[]} initialUseFiles={false} />);
      expect(screen.getByRole('radio', { name: 'No' })).toBeChecked();
      expect(onChangeUseFiles).not.toHaveBeenCalled();
    });
  });
});
