import { Module } from '@nestjs/common';
import { OpenStackService } from './openstack.service';
import { PortalController } from './portal.controller';
import { StoreService } from './store.service';

@Module({
  controllers: [PortalController],
  providers: [StoreService, OpenStackService],
})
export class AppModule {}
