import React from 'react';

import {PRIMARY_TEXT} from '../Cells/GlassCard';
import GlassButtonV2, {type ButtonProps} from './GlassButtonV2';

export const WHITE_BUTTON_TINT = '#ffffff';

const colors = {
  face: WHITE_BUTTON_TINT,
  edge: '#C7CFD8',
  reflection: '#E7EDF3',
  shadow: 'rgba(57, 72, 90, 0.16)',
  text: PRIMARY_TEXT,
};

interface Props extends ButtonProps {
  textInterpolation?: Record<string, unknown>;
  compact?: boolean;
}

const WhiteButtonV2: React.FC<Props> = props => (
  <GlassButtonV2 {...props} colors={colors} />
);

export default WhiteButtonV2;
