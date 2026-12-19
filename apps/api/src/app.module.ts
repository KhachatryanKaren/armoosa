import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { AlertController } from './alerts/alert.controller.js';
import { AlertService } from './alerts/alert.service.js';
import { AuditController } from './audit/audit.controller.js';
import { AuditService } from './audit/audit.service.js';
import { HistoryService } from './audit/history.service.js';
import { SealService } from './audit/seal.service.js';
import { AccessGuard } from './auth/access.guard.js';
import { AppAuthController, AuthController } from './auth/auth.controller.js';
import { AccountController } from './auth/account.controller.js';
import { AccountService } from './auth/account.service.js';
import { AuthService } from './auth/auth.service.js';
import { PasswordResetController } from './auth/password-reset.controller.js';
import { PasswordResetService } from './auth/password-reset.service.js';
import { TwoStepController } from './auth/two-step.controller.js';
import { TwoStepService } from './auth/two-step.service.js';
import { ChangeController } from './changes/change.controller.js';
import { ChangeFeed } from './changes/change-feed.js';
import { ChangeInterceptor } from './changes/change.interceptor.js';
import { ChargeController } from './charges/charge.controller.js';
import { ChargeService } from './charges/charge.service.js';
import { ClaimController } from './claims/claim.controller.js';
import { ClaimService } from './claims/claim.service.js';
import { ClaimAnswerFileService } from './claims/claim-answer-file.service.js';
import { ClaimAnswerService } from './claims/claim-answer.service.js';
import { ClaimVoidService } from './claims/claim-void.service.js';
import { ClaimSetupService } from './claims/claim-setup.service.js';
import { loggerOptions } from './config/logger.js';
import { DatabaseModule } from './database/database.module.js';
import { ChatController, DriverChatController } from './chats/chat.controller.js';
import { ChatService } from './chats/chat.service.js';
import { DispatcherController } from './dispatchers/dispatcher.controller.js';
import { DispatcherService } from './dispatchers/dispatcher.service.js';
import { DriverController } from './driver/driver.controller.js';
import { DriverService } from './driver/driver.service.js';
import { EmailModule } from './email/email.module.js';
import { ErrorReportController } from './errors/error-report.controller.js';
import { ErrorReports } from './errors/error-reports.js';
import { HealthController } from './health/health.controller.js';
import { InspectionController } from './inspections/inspection.controller.js';
import { RunController } from './runs/run.controller.js';
import { RunService } from './runs/run.service.js';
import { InvoiceController } from './invoices/invoice.controller.js';
import { InvoiceService } from './invoices/invoice.service.js';
import { AdjustmentService } from './reports/adjustment.service.js';
import { ReportController } from './reports/report.controller.js';
import { ReportService } from './reports/report.service.js';
import { OverviewController } from './overview/overview.controller.js';
import { ProblemController } from './problems/problem.controller.js';
import { ProblemService } from './problems/problem.service.js';
import { importControllers } from './records/import.controller.js';
import { ImportService } from './records/import.service.js';
import { recordControllers } from './records/record.controller.js';
import { RecordService } from './records/record.service.js';
import { ScheduleController } from './schedules/schedule.controller.js';
import { AutomaticRunsService } from './schedules/automatic-runs.service.js';
import { RunUpdateService } from './schedules/run-update.service.js';
import { ScheduleService } from './schedules/schedule.service.js';
import { SettingsController } from './settings/settings.controller.js';
import { TeamController } from './team/team.controller.js';
import { TeamService } from './team/team.service.js';
import {
  DriverMessageController,
  MessageController,
  MessagePinController,
} from './messages/message.controller.js';
import { MessageService } from './messages/message.service.js';
import { DriverTripChatController, TripChatController } from './messages/trip-chat.controller.js';
import { TripChatService } from './messages/trip-chat.service.js';
import { OdometerController } from './vehicles/odometer.controller.js';
import { TripController } from './trips/trip.controller.js';
import { PassengerService } from './trips/passenger.service.js';
import { AssignmentService } from './trips/assignment.service.js';
import { CancelService } from './trips/cancel.service.js';
import { TripLogService } from './trips/trip-log.service.js';
import { TripImportService } from './trips/trip-import.service.js';
import { TripService } from './trips/trip.service.js';

@Module({
  imports: [
    LoggerModule.forRoot(loggerOptions),
    // Counted per address, in memory. Several API servers will need a shared store.
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 600 }]),
    DatabaseModule,
    EmailModule,
  ],
  controllers: [
    HealthController,
    ErrorReportController,
    AuthController,
    AppAuthController,
    TwoStepController,
    AccountController,
    PasswordResetController,
    TeamController,
    SettingsController,
    AuditController,
    OverviewController,
    TripController,
    ScheduleController,
    DispatcherController,
    ProblemController,
    ChargeController,
    InvoiceController,
    ClaimController,
    ReportController,
    DriverController,
    InspectionController,
    RunController,
    OdometerController,
    AlertController,
    MessageController,
    DriverMessageController,
    MessagePinController,
    TripChatController,
    DriverTripChatController,
    ChatController,
    DriverChatController,
    ChangeController,
    ...recordControllers,
    ...importControllers,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AccessGuard },
    { provide: APP_INTERCEPTOR, useClass: ChangeInterceptor },
    ErrorReports,
    ChangeFeed,
    AuthService,
    TwoStepService,
    AccountService,
    PasswordResetService,
    TeamService,
    AuditService,
    HistoryService,
    SealService,
    AutomaticRunsService,
    RecordService,
    ImportService,
    PassengerService,
    AssignmentService,
    CancelService,
    TripLogService,
    TripImportService,
    TripService,
    RunUpdateService,
    ScheduleService,
    RunService,
    DispatcherService,
    ProblemService,
    ChargeService,
    InvoiceService,
    ClaimAnswerService,
    ClaimAnswerFileService,
    ClaimVoidService,
    ClaimSetupService,
    ClaimService,
    ReportService,
    AdjustmentService,
    DriverService,
    AlertService,
    MessageService,
    TripChatService,
    ChatService,
  ],
})
export class AppModule {}
