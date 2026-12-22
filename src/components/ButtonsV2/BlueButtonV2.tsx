import React from 'react';

import {GLASS_BUTTON_TINT} from '../Buttons/GlassButtonSurface';
import GlassButtonV2, {type ButtonProps} from './GlassButtonV2';

export {BUTTON_HEIGHT_RATIO} from './GlassButtonV2';

const colors = {
  face: GLASS_BUTTON_TINT,
  edge: '#1354CB',
  reflection: '#80AEF8',
  shadow: 'rgba(62, 113, 209, 0.44)',
  text: '#fff',
};

interface Props extends ButtonProps {
  loading?: boolean;
}

const BlueButtonV2: React.FC<Props> = props => (
  <GlassButtonV2 {...props} colors={colors} />
);

export default BlueButtonV2;
