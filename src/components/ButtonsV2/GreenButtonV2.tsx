import React from 'react';

import GlassButtonV2 from './GlassButtonV2';

export const GREEN_BUTTON_TINT = '#20BB74';

const colors = {
  face: GREEN_BUTTON_TINT,
  edge: '#169D60',
  reflection: '#8DE1BA',
  shadow: 'rgba(43, 159, 105, 0.4)',
  text: '#fff',
};

interface Props {
  textKey: string;
  textDomain: string;
  onPress: () => void;
  disabled?: boolean;
}

const GreenButtonV2: React.FC<Props> = props => (
  <GlassButtonV2 {...props} colors={colors} />
);

export default GreenButtonV2;
