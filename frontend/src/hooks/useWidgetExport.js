import { useCallback } from 'react';
import { blobToCsvDownload, checkboxesToIds } from '../utils';

const CSV_FORMULA_PREFIX_PATTERN = /^\s*[=+\-@]/;

function formatCsvCell(value) {
  const stringValue = typeof value === 'string' ? value : String(value ?? '');
  const sanitizedValue =
    typeof value === 'string' && CSV_FORMULA_PREFIX_PATTERN.test(stringValue)
      ? `'${stringValue}`
      : stringValue;

  return /[,"\n]/.test(sanitizedValue) ? `"${sanitizedValue.replace(/"/g, '""')}"` : sanitizedValue;
}

/**
 * Builds a CSV string from widget table rows ({ heading, data: [{ value }] }),
 * with a header row of exportHeading followed by headers.
 */
export function widgetRowsToCsv(rows, headers, exportHeading, exportDataName = null) {
  const headerData = headers.map((h) => ({ title: h, value: h }));
  return [{ heading: exportHeading, data: headerData }, ...rows]
    .map((row) => {
      const dataToUse = (!row?.data && exportDataName ? row?.[exportDataName] : row?.data) || [];
      const rowValues = dataToUse.map((d) => formatCsvCell(d?.value ?? ''));
      const heading = typeof row?.heading === 'string' ? row.heading : String(row?.heading ?? '');
      return `${formatCsvCell(heading)},${rowValues.join(',')}`;
    })
    .join('\n');
}

export default function useWidgetExport(
  data,
  headers,
  checkboxes,
  exportHeading,
  exportName,
  exportDataName = null // Specify the data to export.
) {
  const exportRows = useCallback(
    (exportType) => {
      try {
        let dataToExport = data;
        if (exportType === 'selected') {
          const selectedRowsIds = checkboxesToIds(checkboxes);
          // Filter the recipients to export to only include the selected rows.
          dataToExport = data.filter((row) => selectedRowsIds.includes(row.id));
        }

        const blob = new Blob(
          [widgetRowsToCsv(dataToExport, headers, exportHeading, exportDataName)],
          {
            type: 'text/csv',
          }
        );
        blobToCsvDownload(blob, exportName);
      } catch (error) {
        // eslint-disable-next-line no-console
        console.error(error);
      }
    },
    [checkboxes, data, exportHeading, exportName, headers, exportDataName]
  );

  return {
    exportRows,
  };
}
