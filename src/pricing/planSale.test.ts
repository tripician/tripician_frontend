import { describe, it, expect } from 'vitest';
import { saleLabel, strikePrice } from './planSale';

describe('strikePrice', () => {
  it('strikes the MRP when a sale actually moved the price', () => {
    expect(strikePrice(199, 159)).toBe(199);
  });

  it('shows one number when nothing is running', () => {
    expect(strikePrice(149, 149)).toBeNull();
  });

  it('refuses an MRP below the payable price, which would advertise a saving that is not there', () => {
    expect(strikePrice(99, 149)).toBeNull();
  });

  it('shows one number on a server that sends no MRP', () => {
    expect(strikePrice(undefined, 149)).toBeNull();
    expect(strikePrice(null, 149)).toBeNull();
  });

  it('never strikes a free plan', () => {
    expect(strikePrice(199, 0)).toBeNull();
  });

  it('ignores a number that is not one', () => {
    expect(strikePrice(Number.NaN, 149)).toBeNull();
    expect(strikePrice(Number.POSITIVE_INFINITY, 149)).toBeNull();
  });
});

describe('saleLabel', () => {
  it('names the reason and works out the saving itself', () => {
    expect(saleLabel('Festive offer', 200, 100)).toBe('Festive offer, 50% off');
  });

  it('gives each period its own percentage, because a discount holds two prices', () => {
    // The owner wanted a round 500 a year against an MRP of 1,299, which is not
    // the same cut as 100 against 200. Both are true at once.
    expect(saleLabel('Festive offer', 200, 100)).toBe('Festive offer, 50% off');
    expect(saleLabel('Festive offer', 1299, 500)).toBe('Festive offer, 62% off');
  });

  it('falls back to the percentage when the name is just a number', () => {
    expect(saleLabel('99', 149, 1.49)).toBe('99% off');
    expect(saleLabel('  40  ', 200, 100)).toBe('50% off');
  });

  it('falls back to the percentage when there is no name at all', () => {
    expect(saleLabel(null, 200, 100)).toBe('50% off');
    expect(saleLabel('   ', 200, 100)).toBe('50% off');
  });

  it('says nothing when no sale is running', () => {
    expect(saleLabel('Festive offer', 149, 149)).toBeNull();
    expect(saleLabel('Festive offer', undefined, 149)).toBeNull();
    expect(saleLabel('Festive offer', 199, 0)).toBeNull();
  });

  // A discount may cover one period only; the server sends the MRP as the price for the other.
  it('marks only the period a yearly offer actually cuts', () => {
    expect(saleLabel('Pro 50% Yearly', 149, 149)).toBeNull();
    expect(strikePrice(149, 149)).toBeNull();

    expect(saleLabel('Pro 50% Yearly', 1299, 500)).toBe('Pro 50% Yearly, 62% off');
    expect(strikePrice(1299, 500)).toBe(1299);
  });
});
