const KEY = 'cm:adminViewMode';

export const getViewMode = () => {
  try {
    return window.sessionStorage.getItem(KEY) === 'edit' ? 'edit' : 'view';
  } catch {
    return 'view';
  }
};

export const hasChosenViewMode = () => {
  try {
    return window.sessionStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
};

export const setViewMode = mode => {
  try {
    window.sessionStorage.setItem(KEY, mode);
  } catch {
    /* ignore: stays in View */
  }
};
