import React from 'react';

import TabScreenHeader from './TabScreenHeader';
import {useGlassShopFeed} from './glassChromeFeeds';
import {useAppSelector} from '../store/hooks';

const ShopHeader = () => {
  const shop = useGlassShopFeed();
  const pickerOpen = useAppSelector(
    state => state.nexusshopaccount.isCountryPickerOpen,
  );
  if (!shop) return null;
  return (
    <TabScreenHeader
      page={1}
      transition={shop.transition}
      presented={shop.presented}
      drawerOpen={shop.drawerOpen}
      onBack={shop.onBack}
      onToggleDrawer={shop.onToggleDrawer}
      actionLabel="Shop account"
      actionHidden={pickerOpen}
    />
  );
};

export default ShopHeader;
