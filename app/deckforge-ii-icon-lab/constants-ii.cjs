'use strict';
// II-owned D200X layout contract. The last two protocol cells share one wide key.
const COLUMNS=5, ROWS=3;
const KEY_SLOTS=COLUMNS*ROWS;
const KEY_COUNT=KEY_SLOTS; // Legacy protocol consumer contract: 15.
const PHYSICAL_KEY_COUNT=KEY_SLOTS-1;
const WIDE_INDEX=PHYSICAL_KEY_COUNT-1;
const WIDE_SLOT=WIDE_INDEX%COLUMNS+'_'+Math.floor(WIDE_INDEX/COLUMNS);
const DEFAULT_FONT={
  Align:'bottom', Color:0xffffff, FontName:'Source Han Sans SC',
  ShowTitle:true, Size:10, Weight:80
};
module.exports={COLUMNS,ROWS,KEY_SLOTS,KEY_COUNT,PHYSICAL_KEY_COUNT,WIDE_INDEX,WIDE_SLOT,DEFAULT_FONT};
