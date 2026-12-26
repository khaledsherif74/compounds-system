import { combineReducers, configureStore } from '@reduxjs/toolkit';
import accessLogs from './accessLogs.slice';
import auth, { login, logout, sessionExpired } from './auth.slice';
import dashboard from './dashboard.slice';
import gates from './gates.slice';
import ui from './ui.slice';
import users from './users.slice';
import vehicles from './vehicles.slice';

const appReducer = combineReducers({
  auth,
  ui,
  users,
  vehicles,
  gates,
  accessLogs,
  dashboard,
});

const SESSION_BOUNDARY = [
  login.fulfilled.type,
  logout.fulfilled.type,
  logout.rejected.type,
  sessionExpired.type,
];

const rootReducer = (state, action) => {
  if (state && SESSION_BOUNDARY.includes(action.type)) {
    return appReducer({ auth: state.auth, ui: state.ui }, action);
  }
  return appReducer(state, action);
};

export const store = configureStore({ reducer: rootReducer });
