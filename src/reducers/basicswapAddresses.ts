import {createSlice, PayloadAction} from '@reduxjs/toolkit';
import {PURGE} from 'redux-persist';

interface IMbsxAddresses {
  lastCoin: string;
}

const initialState: IMbsxAddresses = {
  lastCoin: '',
};

export const mbsxAddressesSlice = createSlice({
  name: 'mbsxAddresses',
  initialState,
  reducers: {
    setLastCoin: (state, action: PayloadAction<string>) => {
      state.lastCoin = action.payload;
    },
    addressesCleared: () => initialState,
  },
  extraReducers: builder => {
    builder.addCase(PURGE, () => initialState);
  },
});

export const {setLastCoin, addressesCleared} = mbsxAddressesSlice.actions;

export default mbsxAddressesSlice.reducer;
