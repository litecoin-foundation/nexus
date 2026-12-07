import React from 'react';
import {createStackNavigator} from '@react-navigation/stack';

import Auth from '../screens/Auth/Auth';
import Forgot from '../screens/Auth/Forgot';
import ChangePincode from '../screens/Settings/ChangePincode';
import {ScreenHeaderNavigationOptions} from '../components/ScreenHeader';

const Stack = createStackNavigator();

function AuthStack(): React.JSX.Element {
  return (
    <Stack.Navigator
      initialRouteName="Auth"
      screenOptions={{
        headerTitleAlign: 'center',
        headerTransparent: true,
        headerBackButtonDisplayMode: 'minimal',
        headerTintColor: 'white',
      }}>
      <Stack.Screen
        name="Auth"
        component={Auth}
        options={ScreenHeaderNavigationOptions}
      />
      <Stack.Screen
        name="Forgot"
        component={Forgot}
        options={ScreenHeaderNavigationOptions}
      />
      <Stack.Screen
        name="ChangePincode"
        component={ChangePincode}
        options={ScreenHeaderNavigationOptions}
      />
    </Stack.Navigator>
  );
}

export default AuthStack;
