import React, { useId, useMemo, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';

export default function SearchableSelect({
  value,
  onChange,
  items,
  placeholder,
  disabled = false,
  loading = false,
  invalid = false,
  emptyMessage = 'No departments found.',
  ...accessibility
}) {
  const controlId = useId();
  const listId = `department-options-${controlId}`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const selected = items.find((item) => String(item.id) === String(value));
  const filtered = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return normalizedQuery
      ? items.filter((item) => item.name.toLocaleLowerCase().includes(normalizedQuery))
      : items;
  }, [items, query]);
  const selectedIndex = Math.min(activeIndex, filtered.length - 1);

  function showOptions() {
    if (disabled) return;
    if (!open) {
      setOpen(true);
      setQuery('');
      setActiveIndex(0);
    }
  }

  function selectDepartment(item) {
    onChange(String(item.id));
    setOpen(false);
    setQuery('');
    setActiveIndex(0);
  }

  function handleKeyDown(event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        showOptions();
        return;
      }
      if (filtered.length) {
        const direction = event.key === 'ArrowDown' ? 1 : -1;
        setActiveIndex((current) => (current + direction + filtered.length) % filtered.length);
      }
    } else if (event.key === 'Enter' && open && filtered[selectedIndex]) {
      event.preventDefault();
      selectDepartment(filtered[selectedIndex]);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
      setQuery('');
    }
  }

  return (
    <span className="searchable-select">
      <span className={`searchable-select-control ${invalid ? 'invalid' : ''}`}>
        <Search size={15} aria-hidden="true" />
        <input
          {...accessibility}
          id={accessibility.id || controlId}
          className="searchable-select-input"
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open && selectedIndex >= 0 ? `${listId}-${selectedIndex}` : undefined}
          aria-invalid={invalid || accessibility['aria-invalid'] || undefined}
          aria-required="true"
          autoComplete="off"
          value={open ? query : selected?.name || ''}
          placeholder={placeholder}
          disabled={disabled}
          onFocus={showOptions}
          onClick={showOptions}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
            setActiveIndex(0);
          }}
          onKeyDown={handleKeyDown}
          onBlur={() => {
            setOpen(false);
            setQuery('');
          }}
        />
        {loading
          ? <span className="searchable-select-spinner" role="status" aria-label="Loading departments" />
          : <ChevronDown size={15} aria-hidden="true" />}
      </span>
      {value && <input type="hidden" name="departmentId" value={value} />}
      {open && !disabled && (
        <ul className="searchable-select-options" id={listId} role="listbox">
          {filtered.length
            ? filtered.map((item, index) => (
              <li
                key={item.id}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={String(item.id) === String(value)}
                className={index === selectedIndex ? 'active' : ''}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => selectDepartment(item)}
              >
                {item.name}
              </li>
            ))
            : <li className="searchable-select-empty" role="status">{emptyMessage}</li>}
        </ul>
      )}
    </span>
  );
}
