import { jsPDF } from 'jspdf';
import type { ClientProfile, SessionDetail, TherapistProfile } from '../../shared/types';

export function exportSessionPdf(
  detail: SessionDetail,
  client: ClientProfile,
  therapist: TherapistProfile | null
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 48;
  const contentWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 54;
  let y = 50;

  function ensureSpace(needed = 24) {
    if (y + needed > bottomLimit) {
      doc.addPage();
      y = 52;
    }
  }

  function drawSectionHeading(title: string) {
    ensureSpace(34);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(74, 93, 78);
    doc.text(title.toUpperCase(), marginX, y);
    y += 6;
    doc.setDrawColor(229, 224, 216);
    doc.setLineWidth(0.75);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 14;
  }

  function addParagraph(
    text: string,
    options: {
      fontSize?: number;
      color?: [number, number, number];
      bold?: boolean;
      indent?: number;
      width?: number;
      lineHeight?: number;
      gapAfter?: number;
    } = {}
  ) {
    const fontSize = options.fontSize ?? 10;
    const color = options.color ?? [31, 36, 33];
    const bold = options.bold ?? false;
    const indent = options.indent ?? 0;
    const width = options.width ?? contentWidth - indent;
    const lineHeight = options.lineHeight ?? 1.45;
    const step = fontSize * lineHeight;

    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(color[0], color[1], color[2]);

    const lines = doc.splitTextToSize(text, width) as string[];
    for (const line of lines) {
      ensureSpace(step);
      doc.text(line, marginX + indent, y);
      y += step;
    }
    if (options.gapAfter) {
      y += options.gapAfter;
    }
  }

  // Top Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(74, 93, 78);
  doc.text('IN THE ROOM  ·  PRACTICE SESSION RECORD', marginX, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(90, 96, 91);
  doc.text(new Date(detail.startedAt).toLocaleDateString(), pageWidth - marginX, y, {
    align: 'right',
  });
  y += 22;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(31, 36, 33);
  doc.text(`${client.name} — Session ${detail.sessionNumber}`, marginX, y);
  y += 14;

  doc.setDrawColor(74, 93, 78);
  doc.setLineWidth(1.2);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 22;

  // Client & Therapist Metadata Box
  const durationText =
    detail.durationSeconds !== null
      ? `${Math.floor(detail.durationSeconds / 60)}m ${detail.durationSeconds % 60}s`
      : 'N/A';

  drawSectionHeading('Client & Session Overview');

  const metaRows: Array<[string, string]> = [
    ['Client', `${client.name} (${client.age}, ${client.location} · ${client.occupation})`],
    ['Concern', client.presentingConcern],
    [
      'Therapist',
      therapist
        ? `${therapist.name} (${therapist.trainingLevel || 'Trainee'})`
        : 'Practitioner',
    ],
    ['Session', `Session ${detail.sessionNumber}  ·  ${new Date(detail.startedAt).toLocaleString()}  ·  Duration: ${durationText}`],
  ];

  const labelWidth = 76;
  for (const [label, value] of metaRows) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(90, 96, 91);
    const valLines = doc.splitTextToSize(value, contentWidth - labelWidth) as string[];
    const blockHeight = Math.max(14, valLines.length * 13.5);
    ensureSpace(blockHeight + 4);

    doc.text(label, marginX, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(31, 36, 33);
    let lineY = y;
    for (const vLine of valLines) {
      doc.text(vLine, marginX + labelWidth, lineY);
      lineY += 13.5;
    }
    y = lineY + 4;
  }

  y += 8;
  addParagraph(`Background: ${client.background}`, {
    fontSize: 9.5,
    color: [90, 96, 91],
    gapAfter: 14,
  });

  // Session Summary
  if (detail.summary?.summaryText) {
    drawSectionHeading('Session Summary');
    addParagraph(detail.summary.summaryText, {
      fontSize: 10,
      color: [31, 36, 33],
      gapAfter: 12,
    });
  }

  // Gemini Practice Scorecard
  if (detail.scorecard) {
    drawSectionHeading('Practice Reflection & Scorecard');
    addParagraph(detail.scorecard.overallImpression, {
      fontSize: 10,
      color: [31, 36, 33],
      gapAfter: 10,
    });

    for (const dim of detail.scorecard.dimensions) {
      const obsLines = doc.splitTextToSize(dim.observation, contentWidth - 20) as string[];
      const cardHeight = 28 + obsLines.length * 13;
      ensureSpace(cardHeight + 8);

      doc.setFillColor(250, 248, 245);
      doc.setDrawColor(229, 224, 216);
      doc.roundedRect(marginX, y - 10, contentWidth, cardHeight, 4, 4, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(31, 36, 33);
      doc.text(dim.name, marginX + 10, y + 4);

      doc.setTextColor(74, 93, 78);
      doc.text(`${dim.score} / 5`, pageWidth - marginX - 10, y + 4, { align: 'right' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(90, 96, 91);
      let obsY = y + 19;
      for (const line of obsLines) {
        doc.text(line, marginX + 10, obsY);
        obsY += 13;
      }
      y += cardHeight + 2;
    }

    if (detail.scorecard.strengths.length > 0) {
      y += 4;
      addParagraph('Observed Strengths:', { fontSize: 9.5, bold: true, color: [74, 93, 78], gapAfter: 2 });
      for (const s of detail.scorecard.strengths) {
        addParagraph(`• ${s}`, { fontSize: 9.5, indent: 8, gapAfter: 2 });
      }
    }

    if (detail.scorecard.growthAreas.length > 0) {
      y += 4;
      addParagraph('Areas to Experiment With:', { fontSize: 9.5, bold: true, color: [181, 101, 77], gapAfter: 2 });
      for (const g of detail.scorecard.growthAreas) {
        addParagraph(`• ${g}`, { fontSize: 9.5, indent: 8, gapAfter: 2 });
      }
    }

    if (detail.scorecard.nextSessionFocus) {
      y += 4;
      addParagraph(`Next Session Focus: ${detail.scorecard.nextSessionFocus}`, {
        fontSize: 9.5,
        bold: true,
        color: [74, 93, 78],
        gapAfter: 12,
      });
    }
  }

  // Transcript
  drawSectionHeading('Conversation Transcript');
  for (const m of detail.transcript) {
    const speaker = m.speaker === 'therapist' ? 'Therapist' : client.name;
    const speakerColor: [number, number, number] =
      m.speaker === 'therapist' ? [74, 93, 78] : [31, 36, 33];

    const bodyLines = doc.splitTextToSize(m.content, contentWidth - 12) as string[];
    ensureSpace(20 + bodyLines.length * 14);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(speakerColor[0], speakerColor[1], speakerColor[2]);
    doc.text(speaker, marginX, y);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(130, 134, 130);
    doc.text(`Turn ${m.turnIndex + 1}`, pageWidth - marginX, y, { align: 'right' });
    y += 13;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(31, 36, 33);
    for (const line of bodyLines) {
      ensureSpace(14.5);
      doc.text(line, marginX + 12, y);
      y += 14.5;
    }
    y += 7;
  }

  // Page numbers on all pages
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(130, 134, 130);
    doc.text(`In The Room · Simulated Training Record`, marginX, pageHeight - 28);
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - marginX, pageHeight - 28, {
      align: 'right',
    });
  }

  doc.save(`${client.id}-session-${detail.sessionNumber}-report.pdf`);
}
