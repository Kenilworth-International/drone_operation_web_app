import React, { useRef, useState } from 'react';
import {
  FaArrowDown,
  FaArrowUp,
  FaChevronDown,
  FaChevronRight,
  FaPlus,
  FaTrash,
  FaUpload,
} from 'react-icons/fa';
import { toast } from 'react-toastify';
import { useUploadSystemMailFooterImageMutation } from '../../../api/services NodeJs/systemMailApi';
import { emptyBlock, generateFooterHtml, newId, resolveMediaUrl } from './mailFooterLayout';

function updateBlock(layout, rowId, blockId, patch) {
  return {
    ...layout,
    rows: layout.rows.map((row) =>
      row.id !== rowId
        ? row
        : {
            ...row,
            blocks: row.blocks.map((b) => (b.id === blockId ? { ...b, ...patch } : b)),
          }
    ),
  };
}

function ImageBlockEditor({ rowId, block, layout, onChange }) {
  const fileRef = useRef(null);
  const [uploadImage, { isLoading: uploading }] = useUploadSystemMailFooterImageMutation();
  const [openMore, setOpenMore] = useState(false);

  const onUpload = async (file) => {
    if (!file) return;
    try {
      const fd = new FormData();
      fd.append('image', file);
      const result = await uploadImage(fd).unwrap();
      const url = result?.url || result?.urlPath;
      if (!url) throw new Error('Upload returned no URL');
      // Persist absolute API URL when possible so live frontend / emails resolve media.
      onChange(
        updateBlock(layout, rowId, block.id, {
          src: resolveMediaUrl(url) || url,
          alt: block.alt || file.name?.replace(/\.[^.]+$/, '') || 'Image',
        })
      );
      toast.success('Image uploaded');
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Upload failed');
    }
  };

  return (
    <div className="mfb-block mfb-block--image">
      <div className="mfb-block__head">
        <span className="mfb-block__badge">Image</span>
      </div>
      <div className="mfb-image-row">
        <button
          type="button"
          className="mfb-image-thumb"
          disabled={uploading}
          onClick={() => fileRef.current?.click()}
          title="Upload image"
        >
          {block.src ? (
            <img
              src={resolveMediaUrl(block.src)}
              alt={block.alt || ''}
              width={block.width || 48}
              height={block.height || 48}
            />
          ) : (
            <span>
              <FaUpload aria-hidden />
              Upload
            </span>
          )}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp,image/svg+xml"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            void onUpload(file);
          }}
        />
        <div className="mfb-image-actions">
          <div className="mfb-size-row">
            <label>
              W <span className="mfb-size-hint">(max 400)</span>
              <input
                type="number"
                min={8}
                max={400}
                value={block.width ?? ''}
                onChange={(e) => {
                  const raw = e.target.value;
                  onChange(
                    updateBlock(layout, rowId, block.id, {
                      width: raw === '' ? '' : Number(raw),
                    })
                  );
                }}
                onBlur={() => {
                  const n = Number(block.width);
                  if (!Number.isFinite(n) || n < 8) {
                    onChange(updateBlock(layout, rowId, block.id, { width: 48 }));
                  } else if (n > 400) {
                    onChange(updateBlock(layout, rowId, block.id, { width: 400 }));
                  }
                }}
              />
            </label>
            <label>
              H <span className="mfb-size-hint">(max 400)</span>
              <input
                type="number"
                min={8}
                max={400}
                value={block.height ?? ''}
                onChange={(e) => {
                  const raw = e.target.value;
                  onChange(
                    updateBlock(layout, rowId, block.id, {
                      height: raw === '' ? '' : Number(raw),
                    })
                  );
                }}
                onBlur={() => {
                  const n = Number(block.height);
                  if (!Number.isFinite(n) || n < 8) {
                    onChange(updateBlock(layout, rowId, block.id, { height: 48 }));
                  } else if (n > 400) {
                    onChange(updateBlock(layout, rowId, block.id, { height: 400 }));
                  }
                }}
              />
            </label>
          </div>
          <button
            type="button"
            className="mfb-more-toggle"
            onClick={() => setOpenMore((v) => !v)}
          >
            {openMore ? <FaChevronDown aria-hidden /> : <FaChevronRight aria-hidden />} More
          </button>
        </div>
      </div>
      {openMore ? (
        <div className="mfb-more">
          <label className="mfb-field">
            <span>Image URL</span>
            <input
              value={block.src || ''}
              onChange={(e) =>
                onChange(updateBlock(layout, rowId, block.id, { src: e.target.value }))
              }
              placeholder="https://… or /uploads/…"
            />
          </label>
          <label className="mfb-field">
            <span>Alt text</span>
            <input
              value={block.alt || ''}
              onChange={(e) =>
                onChange(updateBlock(layout, rowId, block.id, { alt: e.target.value }))
              }
            />
          </label>
          <label className="mfb-field">
            <span>Link</span>
            <input
              value={block.href || ''}
              onChange={(e) =>
                onChange(updateBlock(layout, rowId, block.id, { href: e.target.value }))
              }
              placeholder="https://"
            />
          </label>
        </div>
      ) : null}
    </div>
  );
}

function TextBlockEditor({ rowId, block, layout, onChange }) {
  const [openMore, setOpenMore] = useState(false);
  const isContactStyle = !String(block.title || '').trim() && !String(block.subtitle || '').trim();
  return (
    <div className="mfb-block mfb-block--text">
      <div className="mfb-block__head">
        <span className="mfb-block__badge">Text</span>
      </div>
      <label className="mfb-field">
        <span>Title</span>
        <input
          value={block.title || ''}
          onChange={(e) =>
            onChange(updateBlock(layout, rowId, block.id, { title: e.target.value }))
          }
          placeholder="Company name"
        />
      </label>
      <label className="mfb-field">
        <span>Subtitle</span>
        <input
          value={block.subtitle || ''}
          onChange={(e) =>
            onChange(updateBlock(layout, rowId, block.id, { subtitle: e.target.value }))
          }
          placeholder="Tagline"
        />
      </label>
      {isContactStyle ? (
        <label className="mfb-field">
          <span>Body text</span>
          <textarea
            rows={4}
            value={block.body || ''}
            onChange={(e) =>
              onChange(updateBlock(layout, rowId, block.id, { body: e.target.value }))
            }
            placeholder={'website · email\nphone numbers\naddress'}
          />
        </label>
      ) : null}
      <button
        type="button"
        className="mfb-more-toggle"
        onClick={() => setOpenMore((v) => !v)}
      >
        {openMore ? <FaChevronDown aria-hidden /> : <FaChevronRight aria-hidden />}{' '}
        {isContactStyle ? 'Style & links' : 'Body, style & links'}
      </button>
      {openMore ? (
        <div className="mfb-more">
          {!isContactStyle ? (
            <label className="mfb-field">
              <span>Body text (optional)</span>
              <textarea
                rows={3}
                value={block.body || ''}
                onChange={(e) =>
                  onChange(updateBlock(layout, rowId, block.id, { body: e.target.value }))
                }
                placeholder="Usually leave empty for brand title rows"
              />
            </label>
          ) : null}
          <div className="mfb-inline">
            <label className="mfb-field">
              <span>Title size</span>
              <input
                type="number"
                min={10}
                max={32}
                value={block.titleSize || 15}
                onChange={(e) =>
                  onChange(
                    updateBlock(layout, rowId, block.id, {
                      titleSize: Number(e.target.value) || 15,
                    })
                  )
                }
              />
            </label>
            <label className="mfb-field">
              <span>Title color</span>
              <input
                type="color"
                value={block.titleColor || '#0b2a4a'}
                onChange={(e) =>
                  onChange(
                    updateBlock(layout, rowId, block.id, { titleColor: e.target.value })
                  )
                }
              />
            </label>
            <label className="mfb-check">
              <input
                type="checkbox"
                checked={block.titleBold !== false}
                onChange={(e) =>
                  onChange(
                    updateBlock(layout, rowId, block.id, { titleBold: e.target.checked })
                  )
                }
              />
              Bold
            </label>
          </div>
          <div className="mfb-inline">
            <label className="mfb-field">
              <span>Body size</span>
              <input
                type="number"
                min={10}
                max={20}
                value={block.bodySize || 12}
                onChange={(e) =>
                  onChange(
                    updateBlock(layout, rowId, block.id, {
                      bodySize: Number(e.target.value) || 12,
                    })
                  )
                }
              />
            </label>
            <label className="mfb-field">
              <span>Body color</span>
              <input
                type="color"
                value={block.bodyColor || '#334155'}
                onChange={(e) =>
                  onChange(
                    updateBlock(layout, rowId, block.id, { bodyColor: e.target.value })
                  )
                }
              />
            </label>
            <label className="mfb-check">
              <input
                type="checkbox"
                checked={Boolean(block.borderLeft)}
                onChange={(e) =>
                  onChange(
                    updateBlock(layout, rowId, block.id, { borderLeft: e.target.checked })
                  )
                }
              />
              Left line
            </label>
          </div>
          <div className="mfb-links">
            <div className="mfb-block__subtitle">Make phrases clickable</div>
            {(block.links || []).map((link, idx) => (
              <div key={`${block.id}_link_${idx}`} className="mfb-link-row">
                <input
                  placeholder="Text in body"
                  value={link.label || ''}
                  onChange={(e) => {
                    const links = [...(block.links || [])];
                    links[idx] = { ...links[idx], label: e.target.value };
                    onChange(updateBlock(layout, rowId, block.id, { links }));
                  }}
                />
                <input
                  placeholder="https:// or mailto:"
                  value={link.href || ''}
                  onChange={(e) => {
                    const links = [...(block.links || [])];
                    links[idx] = { ...links[idx], href: e.target.value };
                    onChange(updateBlock(layout, rowId, block.id, { links }));
                  }}
                />
                <button
                  type="button"
                  className="mfb-icon-btn"
                  aria-label="Remove link"
                  onClick={() => {
                    const links = (block.links || []).filter((_, i) => i !== idx);
                    onChange(updateBlock(layout, rowId, block.id, { links }));
                  }}
                >
                  <FaTrash aria-hidden />
                </button>
              </div>
            ))}
            <button
              type="button"
              className="mfb-btn"
              onClick={() =>
                onChange(
                  updateBlock(layout, rowId, block.id, {
                    links: [...(block.links || []), { label: '', href: '' }],
                  })
                )
              }
            >
              <FaPlus aria-hidden /> Add link
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function DividerBlockEditor({ rowId, block, layout, onChange }) {
  return (
    <div className="mfb-block mfb-block--divider">
      <div className="mfb-block__head">
        <span className="mfb-block__badge">Divider</span>
      </div>
      <label className="mfb-field mfb-field--inline">
        <span>Color</span>
        <input
          type="color"
          value={block.color || '#e2e8f0'}
          onChange={(e) =>
            onChange(updateBlock(layout, rowId, block.id, { color: e.target.value }))
          }
        />
      </label>
    </div>
  );
}

function SocialItemRow({ rowId, block, layout, onChange, item, idx }) {
  const fileRef = useRef(null);
  const [uploadImage, { isLoading: uploading }] = useUploadSystemMailFooterImageMutation();

  const patchItem = (patch) => {
    const items = [...(block.items || [])];
    items[idx] = { ...items[idx], ...patch };
    onChange(updateBlock(layout, rowId, block.id, { items }));
  };

  const onUploadIcon = async (file) => {
    if (!file) return;
    try {
      const fd = new FormData();
      fd.append('image', file);
      const result = await uploadImage(fd).unwrap();
      const url = result?.url || result?.urlPath;
      if (!url) throw new Error('Upload returned no URL');
      patchItem({ iconSrc: resolveMediaUrl(url) || url });
      toast.success('Icon uploaded');
    } catch (err) {
      toast.error(err?.data?.message || err?.message || 'Upload failed');
    }
  };

  return (
    <div className="mfb-social-item">
      <div className="mfb-social-item__top">
        <button
          type="button"
          className="mfb-social-icon-preview"
          style={{ background: item.bg || '#334155' }}
          title="Upload SVG or image icon"
          disabled={uploading}
          onClick={() => fileRef.current?.click()}
        >
          {item.iconSrc ? (
            <img src={resolveMediaUrl(item.iconSrc)} alt={item.label || 'icon'} />
          ) : (
            <span>{item.label || '?'}</span>
          )}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp,image/svg+xml"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            void onUploadIcon(file);
          }}
        />
        <div className="mfb-social-item__fields">
          <input
            placeholder="Short label (YT)"
            value={item.label || ''}
            onChange={(e) => patchItem({ label: e.target.value })}
          />
          <input
            placeholder="Profile URL"
            value={item.href || ''}
            onChange={(e) => patchItem({ href: e.target.value })}
          />
        </div>
        <input
          type="color"
          value={item.bg || '#334155'}
          onChange={(e) => patchItem({ bg: e.target.value })}
          title="Button background"
        />
        <button
          type="button"
          className="mfb-icon-btn"
          aria-label="Remove"
          onClick={() => {
            const items = (block.items || []).filter((_, i) => i !== idx);
            onChange(updateBlock(layout, rowId, block.id, { items }));
          }}
        >
          <FaTrash aria-hidden />
        </button>
      </div>
      <div className="mfb-social-item__icon-row">
        <input
          placeholder="Icon URL (SVG / PNG) — or click preview to upload"
          value={item.iconSrc || ''}
          onChange={(e) => patchItem({ iconSrc: e.target.value })}
        />
        <label className="mfb-social-size">
          Size
          <input
            type="number"
            min={16}
            max={48}
            value={item.iconSize ?? 26}
            onChange={(e) =>
              patchItem({
                iconSize: e.target.value === '' ? '' : Number(e.target.value),
              })
            }
            onBlur={() => {
              const n = Number(item.iconSize);
              if (!Number.isFinite(n) || n < 16) patchItem({ iconSize: 26 });
              else if (n > 48) patchItem({ iconSize: 48 });
            }}
          />
        </label>
        {item.iconSrc ? (
          <button type="button" className="mfb-btn" onClick={() => patchItem({ iconSrc: '' })}>
            Clear icon
          </button>
        ) : null}
      </div>
    </div>
  );
}

function SocialBlockEditor({ rowId, block, layout, onChange }) {
  return (
    <div className="mfb-block mfb-block--social">
      <div className="mfb-block__head">
        <span className="mfb-block__badge">Social</span>
      </div>
      <label className="mfb-field">
        <span>Section label</span>
        <input
          value={block.label || ''}
          onChange={(e) =>
            onChange(updateBlock(layout, rowId, block.id, { label: e.target.value }))
          }
        />
      </label>
      <p className="mfb-social-hint">
        Click the square to upload an SVG/PNG icon, or paste an icon URL. Letter labels are used
        when no icon is set.
      </p>
      {(block.items || []).map((item, idx) => (
        <SocialItemRow
          key={`${block.id}_soc_${idx}`}
          rowId={rowId}
          block={block}
          layout={layout}
          onChange={onChange}
          item={item}
          idx={idx}
        />
      ))}
      <button
        type="button"
        className="mfb-btn"
        onClick={() =>
          onChange(
            updateBlock(layout, rowId, block.id, {
              items: [
                ...(block.items || []),
                { label: '', href: '', bg: '#334155', iconSrc: '', iconSize: 26 },
              ],
            })
          )
        }
      >
        <FaPlus aria-hidden /> Add button
      </button>
    </div>
  );
}

export default function MailFooterBuilder({ layout, onChange }) {
  const [openRowId, setOpenRowId] = useState(layout?.rows?.[0]?.id || null);

  if (!layout) return null;

  const previewHtml = generateFooterHtml(layout);

  const moveRow = (index, dir) => {
    const next = [...layout.rows];
    const target = index + dir;
    if (target < 0 || target >= next.length) return;
    const tmp = next[index];
    next[index] = next[target];
    next[target] = tmp;
    onChange({ ...layout, rows: next });
  };

  const removeRow = (rowId) => {
    onChange({ ...layout, rows: layout.rows.filter((r) => r.id !== rowId) });
  };

  const addRow = (withBlocks = []) => {
    const id = newId('row');
    onChange({
      ...layout,
      rows: [...layout.rows, { id, blocks: withBlocks }],
    });
    setOpenRowId(id);
  };

  const addBlock = (rowId, type) => {
    onChange({
      ...layout,
      rows: layout.rows.map((row) =>
        row.id !== rowId ? row : { ...row, blocks: [...row.blocks, emptyBlock(type)] }
      ),
    });
  };

  const removeBlock = (rowId, blockId) => {
    onChange({
      ...layout,
      rows: layout.rows.map((row) =>
        row.id !== rowId
          ? row
          : { ...row, blocks: row.blocks.filter((b) => b.id !== blockId) }
      ),
    });
  };

  return (
    <div className="mfb">
      <div className="mfb-preview-card">
        <div className="mfb-preview-card__head">
          <strong>Preview</strong>
          <div className="mfb-card-colors">
            <label title="Background">
              <input
                type="color"
                value={layout.card?.background || '#f8fafc'}
                onChange={(e) =>
                  onChange({
                    ...layout,
                    card: { ...layout.card, background: e.target.value },
                  })
                }
              />
            </label>
            <label title="Border">
              <input
                type="color"
                value={layout.card?.border || '#e2e8f0'}
                onChange={(e) =>
                  onChange({
                    ...layout,
                    card: { ...layout.card, border: e.target.value },
                  })
                }
              />
            </label>
          </div>
        </div>
        <div
          className="mfb-preview-card__body"
          dangerouslySetInnerHTML={{ __html: previewHtml }}
        />
      </div>

      <div className="mfb-rows">
        {(layout.rows || []).map((row, rowIndex) => {
          const open = openRowId === row.id;
          const summary = (row.blocks || [])
            .map((b) => b.type)
            .join(' + ') || 'empty';
          return (
            <div key={row.id} className={`mfb-row${open ? ' is-open' : ''}`}>
              <div className="mfb-row__head">
                <button
                  type="button"
                  className="mfb-row__bar"
                  onClick={() => setOpenRowId(open ? null : row.id)}
                >
                  <span className="mfb-row__chevron">
                    {open ? <FaChevronDown aria-hidden /> : <FaChevronRight aria-hidden />}
                  </span>
                  <span className="mfb-row__label">
                    Row {rowIndex + 1}
                    <small>
                      {(row.blocks || []).length > 1
                        ? `Side by side · ${summary}`
                        : summary}
                    </small>
                  </span>
                </button>
                <div className="mfb-row__tools">
                  <button
                    type="button"
                    className="mfb-icon-btn"
                    title="Move up"
                    aria-label="Move row up"
                    onClick={() => moveRow(rowIndex, -1)}
                  >
                    <FaArrowUp aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="mfb-icon-btn"
                    title="Move down"
                    aria-label="Move row down"
                    onClick={() => moveRow(rowIndex, 1)}
                  >
                    <FaArrowDown aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="mfb-icon-btn"
                    title="Remove row"
                    aria-label="Remove row"
                    onClick={() => removeRow(row.id)}
                  >
                    <FaTrash aria-hidden />
                  </button>
                </div>
              </div>

              {open ? (
                <div className="mfb-row__body">
                  <div className="mfb-blocks">
                    {(row.blocks || []).map((block) => (
                      <div key={block.id} className="mfb-block-shell">
                        <button
                          type="button"
                          className="mfb-block-remove"
                          aria-label="Remove block"
                          title="Remove"
                          onClick={() => removeBlock(row.id, block.id)}
                        >
                          <FaTrash aria-hidden />
                        </button>
                        {block.type === 'image' ? (
                          <ImageBlockEditor
                            rowId={row.id}
                            block={block}
                            layout={layout}
                            onChange={onChange}
                          />
                        ) : null}
                        {block.type === 'text' ? (
                          <TextBlockEditor
                            rowId={row.id}
                            block={block}
                            layout={layout}
                            onChange={onChange}
                          />
                        ) : null}
                        {block.type === 'divider' ? (
                          <DividerBlockEditor
                            rowId={row.id}
                            block={block}
                            layout={layout}
                            onChange={onChange}
                          />
                        ) : null}
                        {block.type === 'social' ? (
                          <SocialBlockEditor
                            rowId={row.id}
                            block={block}
                            layout={layout}
                            onChange={onChange}
                          />
                        ) : null}
                      </div>
                    ))}
                  </div>
                  <div className="mfb-add-in-row">
                    <span>Add beside / in this row</span>
                    {['image', 'text', 'divider', 'social'].map((type) => (
                      <button
                        key={type}
                        type="button"
                        className="mfb-chip"
                        onClick={() => addBlock(row.id, type)}
                      >
                        {type}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="mfb-add-rows">
        <button type="button" className="mfb-btn mfb-btn--primary" onClick={() => addRow([emptyBlock('text')])}>
          <FaPlus aria-hidden /> Text row
        </button>
        <button
          type="button"
          className="mfb-btn"
          onClick={() => addRow([emptyBlock('image'), emptyBlock('text')])}
        >
          <FaPlus aria-hidden /> Image + text row
        </button>
        <button type="button" className="mfb-btn" onClick={() => addRow([emptyBlock('divider')])}>
          <FaPlus aria-hidden /> Divider
        </button>
        <button type="button" className="mfb-btn" onClick={() => addRow([emptyBlock('social')])}>
          <FaPlus aria-hidden /> Social row
        </button>
      </div>
    </div>
  );
}
