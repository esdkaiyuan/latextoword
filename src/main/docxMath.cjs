'use strict';

const { strFromU8, strToU8, unzipSync, zipSync } = require('fflate');

function escapeXml(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'
  })[character]);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 只替换占位符所在文本，保留同一 run 里其余文本。 */
function replaceMarkerInRun(runXml, marker, omml) {
  const runProperties = runXml.match(/<w:rPr\b[\s\S]*?<\/w:rPr>/)?.[0] ?? '';
  const texts = Array.from(runXml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g));
  const parts = [];
  let inserted = false;
  for (const text of texts) {
    const value = text[1];
    if (!inserted && value.includes(marker)) {
      const [before, ...rest] = value.split(marker);
      const after = rest.join(marker);
      if (before) parts.push(`<w:r>${runProperties}<w:t xml:space="preserve">${before}</w:t></w:r>`);
      parts.push(omml);
      if (after) parts.push(`<w:r>${runProperties}<w:t xml:space="preserve">${after}</w:t></w:r>`);
      inserted = true;
    } else {
      parts.push(`<w:r>${runProperties}<w:t xml:space="preserve">${value}</w:t></w:r>`);
    }
  }
  return parts.length ? parts.join('') : omml;
}

/**
 * html-to-docx 只能生成普通文本。这里在生成的 DOCX 中按占位符把公式文本
 * 替换回原生 OMML，保证富文本保存后 Word 公式仍可编辑。
 */
function injectDocxMath(bytes, formulas) {
  let archive;
  try {
    archive = unzipSync(bytes);
  } catch {
    throw new Error('生成的 DOCX 无法解析');
  }
  const entry = archive['word/document.xml'];
  if (!entry) throw new Error('生成的 DOCX 缺少正文部件');
  let xml = strFromU8(entry);

  if (formulas.some((formula) => formula.omml) && !/xmlns:m=/.test(xml)) {
    xml = xml.replace(/<w:document\b/, '<w:document xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"');
  }

  for (const formula of formulas) {
    if (!xml.includes(formula.marker)) continue;
    const marker = escapeRegExp(formula.marker);
    const runPattern = new RegExp(`<w:r\\b[^>]*>(?:(?!<\\/w:r>)[\\s\\S])*?${marker}(?:(?!<\\/w:r>)[\\s\\S])*?<\\/w:r>`, 'g');
    let replaced = false;
    xml = xml.replace(runPattern, (runXml) => {
      replaced = true;
      if (formula.omml) return replaceMarkerInRun(runXml, formula.marker, formula.omml);
      return runXml.split(formula.marker).join(escapeXml(formula.latex || ''));
    });
    if (!replaced) {
      // 占位符被拆到多个 run 时退化为纯文本，至少不让内部标记流入最终文档。
      xml = xml.split(formula.marker).join(escapeXml(formula.latex || ''));
    }
  }

  archive['word/document.xml'] = strToU8(xml);
  try {
    return zipSync(archive);
  } catch {
    throw new Error('无法写入 Word 公式');
  }
}

module.exports = { injectDocxMath };
