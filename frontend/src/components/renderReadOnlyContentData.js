import React from 'react';
import RichTextContent from './RichTextContent';

export function renderEditor(heading, data) {
  return (
    <RichTextContent value={data} ariaLabel={typeof heading === 'string' ? heading : 'Content'} />
  );
}

export default function renderReadOnlyContentData(heading, data) {
  if (Array.isArray(data)) {
    const cleanData = data.filter((d) => d);
    return (
      <ul>
        {cleanData.map((line, index) => (
          <li key={`${heading}-${index}`} className="margin-bottom-1">
            {renderEditor(heading, line)}
          </li>
        ))}
      </ul>
    );
  }

  return renderEditor(heading, data);
}
