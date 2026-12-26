import { createAsyncThunk } from '@reduxjs/toolkit';
import { getErrorMessage } from '@/utils/apiError';

export const createApiThunk = (type, request, options) =>
  createAsyncThunk(
    type,
    async (arg, { rejectWithValue }) => {
      try {
        return await request(arg);
      } catch (error) {
        return rejectWithValue(getErrorMessage(error));
      }
    },
    options,
  );
