import React, { useEffect, useState, useRef } from 'react';
import '../styles/CustomDropdown.css';
import { Bars } from 'react-loader-spinner';

const CustomDropdown = ({
  options = [],
  onSelect,
  selectedValue,
  selectedValues = [],
  isLoading = false,
  isMulti = false,
  allLabel = 'All',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedOption, setSelectedOption] = useState(null);
  const dropdownRef = useRef(null);

  // Update selectedOption when selectedValue changes
  useEffect(() => {
    setSelectedOption(selectedValue);
  }, [selectedValue]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onDoc = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [isOpen]);

  const toggleDropdown = () => {
    if (!isLoading) {
      setIsOpen(!isOpen);
    }
  };

  const handleOptionSelect = (option) => {
    if (isMulti) {
      if (!option?.id) {
        onSelect([]);
        return;
      }
      const current = Array.isArray(selectedValues) ? selectedValues : [];
      const key = String(option.id);
      const exists = current.some((item) => String(item.id) === key);
      const next = exists
        ? current.filter((item) => String(item.id) !== key)
        : [...current, option];
      onSelect(next);
      return;
    }
    setSelectedOption(option);
    onSelect(option);
    setIsOpen(false);
  };

  const multiLabel = (() => {
    const current = Array.isArray(selectedValues) ? selectedValues : [];
    if (!current.length) return allLabel;
    if (current.length === 1) return current[0]?.group || allLabel;
    return `${current.length} selected`;
  })();

  const getDropdownPosition = () => {
    const dropdown = dropdownRef.current;
    if (dropdown) {
      const dropdownRect = dropdown.getBoundingClientRect();
      const spaceBelow = window.innerHeight - dropdownRect.bottom;

      return spaceBelow < 200 ? 'top' : 'bottom'; // Adjust '200' based on your dropdown height
    }
    return 'bottom';
  };

  const dropdownPosition = getDropdownPosition();

  // Show all options, including those with activated === 0
  const filteredOptions = isMulti
    ? [{ id: '', group: allLabel }, ...options]
    : options;
  const selectedMultiIds = new Set(
    (Array.isArray(selectedValues) ? selectedValues : []).map((item) => String(item.id))
  );

  return (
    <div className="custom-dropdown" ref={dropdownRef}>
      <div
        className={`selected${isMulti && selectedMultiIds.size ? ' has-multi-selection' : ''}`}
        onClick={toggleDropdown}
        disabled={isLoading}
      >
        {isLoading ? (
          <div className="loading-state">
            <Bars
              height={20}
              width={20}
              color="#000000"
              ariaLabel="loading-indicator"
            />
          </div>
        ) : (
          <div className="selected-label">
            {isMulti ? multiLabel : selectedOption?.group || 'Select an option'}
          </div>
        )}
        <img
          src={isOpen ? '../assets/svg/up-arrow.svg' : '../assets/svg/down-arrow.svg'}
          alt="Dropdown icon"
          className={`dropdown-icon ${isOpen ? 'arrow up' : 'arrow down'}`}
        />
      </div>
      {isOpen && !isLoading && (
        <div className={`options ${dropdownPosition}`}>
          {filteredOptions.length > 0 ? (
            filteredOptions.map((option) => (
              <div
                key={option.id}
                className={`option ${
                  option.team_assigned === 0
                    ? 'team-not-assigned'
                    : option.team_assigned === 1
                    ? 'team-assigned'
                    : ''
                } ${
                  isMulti &&
                  ((!option.id && !selectedMultiIds.size) ||
                    selectedMultiIds.has(String(option.id)))
                    ? 'option-selected'
                    : ''
                }`}
                onClick={() => handleOptionSelect(option)}
              >
                {option.group}
              </div>
            ))
          ) : (
            <div className="no-options">No Plans Available</div> // Fallback message
          )}
        </div>
      )}
    </div>
  );
};

export default CustomDropdown;