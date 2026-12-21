import {renderHook} from '@testing-library/react-native';
import {useSendCardLink} from './useSendCardLink';

const mockDispatch = jest.fn();
jest.mock('../../store/hooks', () => ({useAppDispatch: () => mockDispatch}));
jest.mock('../../reducers/deeplinks', () => ({
  unsetDeeplink: () => ({type: 'deeplinks/unsetDeeplink'}),
}));

const link = {uri: 'litecoin:first', requested: false, displayed: false};
beforeEach(() => {
  mockDispatch.mockClear();
});

it('waits for the actual Send card and delivers only the newest pending link', () => {
  const {result, rerender} = renderHook(useSendCardLink, {initialProps: link});
  rerender({...link, requested: true});
  jest.advanceTimersByTime(2000);
  expect(mockDispatch).not.toHaveBeenCalled();

  const latest = {...link, uri: 'litecoin:second', requested: true};
  rerender(latest);
  const handleURI = jest.fn();
  result.current.current = {handleURI};
  rerender({...latest, displayed: true});
  expect(handleURI).toHaveBeenCalledTimes(1);
  expect(handleURI).toHaveBeenCalledWith(latest.uri);
  expect(mockDispatch).toHaveBeenCalledTimes(1);
  expect(handleURI.mock.invocationCallOrder[0]).toBeLessThan(
    mockDispatch.mock.invocationCallOrder[0],
  );
});

it('discards an interrupted request and leaves other app links alone', () => {
  const {result, rerender} = renderHook(useSendCardLink, {initialProps: link});
  rerender({...link, requested: true});
  rerender(link);
  expect(mockDispatch).toHaveBeenCalledTimes(1);

  const handleURI = jest.fn();
  result.current.current = {handleURI};
  rerender({uri: '', requested: true, displayed: true});
  rerender({uri: 'nexus://verifyotp', requested: true, displayed: true});
  expect(handleURI).not.toHaveBeenCalled();
  expect(mockDispatch).toHaveBeenCalledTimes(1);
});
