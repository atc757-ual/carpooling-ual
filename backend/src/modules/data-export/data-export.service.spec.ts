import { Test } from '@nestjs/testing';
import { DataExportCodesService } from '../auth/data-export-codes.service';
import { InvalidVerificationCodeError } from '../auth/errors/invalid-verification-code.error';
import { ChatDataExportService } from '../chat/chat-data-export.service';
import { IncidentDataExportService } from '../incidents/incident-data-export.service';
import { NotificationDataExportService } from '../notifications/notification-data-export.service';
import { RequestDataExportService } from '../requests/request-data-export.service';
import { ReviewDataExportService } from '../reputation/review-data-export.service';
import { TripDataExportService } from '../trips/trip-data-export.service';
import { UserDataExportService } from '../users/user-data-export.service';
import {
  DATA_EXPORT_FORMAT_VERSION,
  dataExportFileName,
  DataExportService,
} from './data-export.service';

describe('DataExportService', () => {
  let service: DataExportService;
  const codes = { requestCode: jest.fn(), consumeCode: jest.fn() };
  const users = { exportForUser: jest.fn() };
  const trips = { exportForUser: jest.fn() };
  const requests = { exportForUser: jest.fn() };
  const chat = { exportForUser: jest.fn() };
  const reviews = { exportForUser: jest.fn() };
  const incidents = { exportForUser: jest.fn() };
  const notifications = { exportForUser: jest.fn() };
  const sources = [
    users,
    trips,
    requests,
    chat,
    reviews,
    incidents,
    notifications,
  ];

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        DataExportService,
        { provide: DataExportCodesService, useValue: codes },
        { provide: UserDataExportService, useValue: users },
        { provide: TripDataExportService, useValue: trips },
        { provide: RequestDataExportService, useValue: requests },
        { provide: ChatDataExportService, useValue: chat },
        { provide: ReviewDataExportService, useValue: reviews },
        { provide: IncidentDataExportService, useValue: incidents },
        { provide: NotificationDataExportService, useValue: notifications },
      ],
    }).compile();
    service = moduleRef.get(DataExportService);
  });

  it('delegates the code request to the codes service', async () => {
    codes.requestCode.mockResolvedValue(undefined);

    await service.requestCode('user-1');

    expect(codes.requestCode).toHaveBeenCalledWith('user-1');
  });

  it('spends the code and gathers what each module gives of the user', async () => {
    const now = new Date('2026-11-30T10:00:00.000Z');
    codes.consumeCode.mockResolvedValue(undefined);
    users.exportForUser.mockResolvedValue({
      account: { email: 'ana@ual.es' },
      profiles: { driver: null, passenger: {} },
      vehicles: [],
      consents: [{ type: 'terms' }],
    });
    trips.exportForUser.mockResolvedValue([{ id: 'trip-1' }]);
    requests.exportForUser.mockResolvedValue([{ id: 'request-1' }]);
    chat.exportForUser.mockResolvedValue([{ body: 'Hola' }]);
    reviews.exportForUser.mockResolvedValue({ given: [], received: [] });
    incidents.exportForUser.mockResolvedValue([]);
    notifications.exportForUser.mockResolvedValue([{ type: 'trip_started' }]);

    const result = await service.confirm('user-1', '123456', now);

    expect(codes.consumeCode).toHaveBeenCalledWith('user-1', '123456');
    for (const source of sources) {
      expect(source.exportForUser).toHaveBeenCalledWith('user-1');
    }
    expect(result).toEqual({
      '@type': 'DataExport',
      formatVersion: DATA_EXPORT_FORMAT_VERSION,
      generatedAt: '2026-11-30T10:00:00.000Z',
      account: { email: 'ana@ual.es' },
      profiles: { driver: null, passenger: {} },
      vehicles: [],
      consents: [{ type: 'terms' }],
      tripsAsDriver: [{ id: 'trip-1' }],
      seatRequests: [{ id: 'request-1' }],
      messages: [{ body: 'Hola' }],
      reviews: { given: [], received: [] },
      incidents: [],
      notifications: [{ type: 'trip_started' }],
    });
  });

  it('reads no data when the code is not valid', async () => {
    codes.consumeCode.mockRejectedValue(new InvalidVerificationCodeError());

    await expect(service.confirm('user-1', '000000')).rejects.toBeInstanceOf(
      InvalidVerificationCodeError,
    );
    for (const source of sources) {
      expect(source.exportForUser).not.toHaveBeenCalled();
    }
  });

  it('names the file after the day it was generated', () => {
    expect(dataExportFileName(new Date('2026-11-30T23:30:00.000Z'))).toBe(
      'carpooling-ual-mis-datos-2026-11-30.json',
    );
  });
});
