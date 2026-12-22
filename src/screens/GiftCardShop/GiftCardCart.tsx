import React, {useContext} from 'react';
import {
  View,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Image,
  Alert,
} from 'react-native';
import {useDispatch, useSelector} from 'react-redux';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import BlueButtonV2 from '../../components/ButtonsV2/BlueButtonV2';
import ShopHeaderBackground from '../../components/GiftCardShop/ShopHeaderBackground';
import {SHEET_BACKGROUND} from '../../components/GlassTxRows';
import TranslateText from '../../components/TranslateText';
import {ScreenSizeContext} from '../../context/screenSize';
import {
  removeGiftCardFromCart,
  updateGiftCardQuantity,
  calculateCartTotal,
  createBTCPayInvoice,
} from '../../reducers/giftcardcart';

interface GiftCardCartItem {
  id: string;
  brand: {
    name: string;
    slug: string;
    logoUrl?: string;
  };
  amount: number;
  currency: string;
  quantity: number;
}

const GiftCardCart: React.FC = () => {
  const dispatch = useDispatch();
  const insets = useSafeAreaInsets();
  const {height: SCREEN_HEIGHT} = useContext(ScreenSizeContext);
  const styles = getStyles(SCREEN_HEIGHT);

  const {items, checkoutLoading, error} = useSelector(
    (state: any) => state.giftcardcart,
  );

  const totalAmount = calculateCartTotal(items);

  const handleRemoveItem = (itemId: string) => {
    dispatch(removeGiftCardFromCart(itemId));
  };

  const handleUpdateQuantity = (itemId: string, quantity: number) => {
    dispatch(updateGiftCardQuantity({itemId, quantity}));
  };

  const handleCheckout = async () => {
    if (items.length === 0) {
      Alert.alert('Cart Empty', 'Please add items to your cart first.');
      return;
    }

    try {
      const checkoutUrl = await dispatch(createBTCPayInvoice(items) as any);

      if (checkoutUrl) {
        // TODO: Navigate to web view or handle checkout URL
        Alert.alert('Checkout', `Redirecting to: ${checkoutUrl}`);
      }
    } catch {
      Alert.alert(
        'Checkout Error',
        'Failed to create checkout. Please try again.',
      );
    }
  };

  const renderCartItem = ({item}: {item: GiftCardCartItem}) => (
    <View style={styles.cartItem}>
      <View style={styles.itemInfo}>
        {item.brand.logoUrl && (
          <Image source={{uri: item.brand.logoUrl}} style={styles.brandLogo} />
        )}
        <View style={styles.itemDetails}>
          <TranslateText
            textValue={item.brand.name}
            maxSizeInPixels={16}
            textStyle={styles.brandName}
            numberOfLines={1}
          />
          <TranslateText
            textValue={`${item.currency} ${item.amount}`}
            maxSizeInPixels={14}
            textStyle={styles.itemAmount}
            numberOfLines={1}
          />
        </View>
      </View>

      <View style={styles.quantityControls}>
        <TouchableOpacity
          style={styles.quantityButton}
          onPress={() => handleUpdateQuantity(item.id, item.quantity - 1)}>
          <TranslateText
            textValue="-"
            maxSizeInPixels={18}
            textStyle={styles.quantityButtonText}
            numberOfLines={1}
          />
        </TouchableOpacity>

        <TranslateText
          textValue={String(item.quantity)}
          maxSizeInPixels={16}
          textStyle={styles.quantity}
          numberOfLines={1}
        />

        <TouchableOpacity
          style={styles.quantityButton}
          onPress={() => handleUpdateQuantity(item.id, item.quantity + 1)}>
          <TranslateText
            textValue="+"
            maxSizeInPixels={18}
            textStyle={styles.quantityButtonText}
            numberOfLines={1}
          />
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        style={styles.removeButton}
        onPress={() => handleRemoveItem(item.id)}>
        <TranslateText
          textValue="X"
          maxSizeInPixels={20}
          textStyle={styles.removeButtonText}
          numberOfLines={1}
        />
      </TouchableOpacity>
    </View>
  );

  const renderEmptyCart = () => (
    <View style={styles.emptyCart}>
      <TranslateText
        textKey="empty_cart"
        domain="nexusShop"
        maxSizeInPixels={20}
        textStyle={styles.emptyCartText}
        numberOfLines={1}
      />
      <TranslateText
        textKey="empty_cart_subtext"
        domain="nexusShop"
        maxSizeInPixels={16}
        textStyle={styles.emptyCartSubtext}
        numberOfLines={2}
      />
    </View>
  );

  return (
    <View style={[styles.container, {paddingBottom: insets.bottom}]}>
      <View style={[styles.header, {paddingTop: insets.top + 20}]}>
        <ShopHeaderBackground />
        <TranslateText
          textValue="Gift Card Cart"
          textStyle={styles.headerTitle}
        />
      </View>

      {items.length === 0 ? (
        renderEmptyCart()
      ) : (
        <>
          <FlatList
            data={items}
            renderItem={renderCartItem}
            keyExtractor={item => item.id}
            style={styles.cartList}
            showsVerticalScrollIndicator={false}
          />

          <View style={styles.footer}>
            <View style={styles.totalSection}>
              <TranslateText
                textKey="cart_total"
                domain="nexusShop"
                maxSizeInPixels={18}
                textStyle={styles.totalLabel}
                numberOfLines={1}
              />
              <TranslateText
                textValue={`USD ${totalAmount.toFixed(2)}`}
                maxSizeInPixels={24}
                textStyle={styles.totalAmount}
                numberOfLines={1}
              />
            </View>

            {error && (
              <TranslateText
                textValue={error}
                maxSizeInPixels={14}
                textStyle={styles.errorText}
                numberOfLines={2}
              />
            )}

            <BlueButtonV2
              textKey="preview_purchase"
              textDomain="buyTab"
              onPress={handleCheckout}
              disabled={checkoutLoading || items.length === 0}
              loading={checkoutLoading}
            />
          </View>
        </>
      )}
    </View>
  );
};

const getStyles = (screenHeight: number) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: SHEET_BACKGROUND,
    },
    header: {
      padding: 20,
    },
    headerTitle: {
      fontSize: 24,
      fontWeight: 'bold',
      color: '#fff',
      fontFamily: 'Satoshi Variable',
      textAlign: 'center',
    },
    cartList: {
      flex: 1,
      paddingHorizontal: 20,
    },
    cartItem: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: '#fff',
      padding: 16,
      marginVertical: 8,
      borderRadius: screenHeight * 0.028,
      borderCurve: 'continuous',
      shadowColor: '#000',
      shadowOffset: {
        width: 0,
        height: 1,
      },
      shadowOpacity: 0.07,
      shadowRadius: 3,
      elevation: 2,
    },
    itemInfo: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
    },
    brandLogo: {
      width: 40,
      height: 40,
      borderRadius: 8,
      marginRight: 12,
    },
    itemDetails: {
      flex: 1,
    },
    brandName: {
      fontSize: 16,
      fontWeight: '600',
      color: '#2E2E2E',
      marginBottom: 4,
    },
    itemAmount: {
      fontSize: 14,
      color: '#747E87',
    },
    quantityControls: {
      flexDirection: 'row',
      alignItems: 'center',
      marginRight: 12,
    },
    quantityButton: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: '#F2F6FD',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'rgba(60, 60, 67, 0.12)',
      justifyContent: 'center',
      alignItems: 'center',
    },
    quantityButtonText: {
      color: '#1162E6',
      fontSize: 18,
      fontWeight: 'bold',
    },
    quantity: {
      marginHorizontal: 12,
      fontSize: 16,
      fontWeight: '600',
      color: '#2E2E2E',
      minWidth: 24,
      textAlign: 'center',
    },
    removeButton: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: '#FFF1F0',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'rgba(239, 51, 41, 0.15)',
      justifyContent: 'center',
      alignItems: 'center',
    },
    removeButtonText: {
      color: '#ef3329',
      fontSize: 20,
      fontWeight: 'bold',
    },
    footer: {
      padding: 20,
      backgroundColor: SHEET_BACKGROUND,
    },
    totalSection: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 20,
    },
    totalLabel: {
      fontSize: 18,
      fontWeight: '600',
      color: '#2E2E2E',
    },
    totalAmount: {
      fontSize: 24,
      fontWeight: 'bold',
      color: '#20BB74',
    },
    errorText: {
      color: '#ff4444',
      fontSize: 14,
      textAlign: 'center',
      marginBottom: 12,
    },
    emptyCart: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 40,
    },
    emptyCartText: {
      fontSize: 20,
      fontWeight: '600',
      color: '#2E2E2E',
      marginBottom: 8,
    },
    emptyCartSubtext: {
      fontSize: 16,
      color: '#747E87',
      textAlign: 'center',
    },
  });

export default GiftCardCart;
